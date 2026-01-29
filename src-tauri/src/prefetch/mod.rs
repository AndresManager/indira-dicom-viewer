//! Prefetch Controller
//!
//! Manages predictive loading of DICOM images based on
//! viewing patterns and a sliding window algorithm.
//! The consumer task reads from the channel and decodes images
//! into pixel_cache + L2 disk ahead of user navigation.

use std::collections::VecDeque;
use std::sync::Arc;
use tokio::sync::{mpsc, Mutex, Semaphore};
use tokio_util::sync::CancellationToken;

use crate::dicom;
use crate::state::AppState;

/// Prefetch priority levels
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Priority {
    /// Immediate neighbors of current image
    Immediate = 0,
    /// Within visible window
    Window = 1,
    /// Preload for smooth scrolling
    Preload = 2,
    /// Background loading
    Background = 3,
}

/// A prefetch request
#[derive(Debug, Clone)]
pub struct PrefetchRequest {
    pub sop_instance_uid: String,
    pub priority: Priority,
    pub cancel_token: CancellationToken,
}

/// Configuration for the prefetch controller
#[derive(Debug, Clone)]
pub struct PrefetchConfig {
    /// Maximum concurrent downloads
    pub max_concurrent: usize,
    /// Window size (images before and after current)
    pub window_size: usize,
    /// Queue capacity
    pub queue_capacity: usize,
}

impl Default for PrefetchConfig {
    fn default() -> Self {
        Self {
            // Increased for better performance with large studies
            max_concurrent: 8,   // Previously 4 - allows more parallel decoding
            window_size: 15,     // Previously 10 - larger prefetch window
            queue_capacity: 200, // Previously 100 - larger queue for big series
        }
    }
}

/// Prefetch controller managing image preloading
pub struct PrefetchController {
    pub config: PrefetchConfig,
    queue: Arc<Mutex<VecDeque<PrefetchRequest>>>,
    active_count: Arc<std::sync::atomic::AtomicUsize>,
    sender: mpsc::Sender<PrefetchRequest>,
}

impl PrefetchController {
    /// Create a new prefetch controller.
    /// Returns (controller, receiver) — the receiver must be passed to `run_prefetch_consumer`.
    pub fn new(config: PrefetchConfig) -> (Self, mpsc::Receiver<PrefetchRequest>) {
        let (sender, receiver) = mpsc::channel(config.queue_capacity);

        tracing::info!(
            max_concurrent = config.max_concurrent,
            window_size = config.window_size,
            "Creating prefetch controller"
        );

        let controller = Self {
            config,
            queue: Arc::new(Mutex::new(VecDeque::new())),
            active_count: Arc::new(std::sync::atomic::AtomicUsize::new(0)),
            sender,
        };

        (controller, receiver)
    }

    /// Request prefetch for an image
    pub async fn request(&self, sop_uid: String, priority: Priority) -> CancellationToken {
        let cancel_token = CancellationToken::new();

        let request = PrefetchRequest {
            sop_instance_uid: sop_uid.clone(),
            priority,
            cancel_token: cancel_token.clone(),
        };

        if let Err(e) = self.sender.send(request).await {
            tracing::warn!(sop_uid = %sop_uid, error = %e, "Failed to queue prefetch request");
        }

        cancel_token
    }

    /// Update the sliding window based on current position
    pub async fn update_window(&self, current_index: usize, series_images: &[String]) {
        let start = current_index.saturating_sub(self.config.window_size);
        let end = (current_index + self.config.window_size).min(series_images.len());

        tracing::debug!(
            current = current_index,
            window_start = start,
            window_end = end,
            "Updating prefetch window"
        );

        // Queue images in priority order
        for (offset, idx) in (current_index..end).chain((start..current_index).rev()).enumerate() {
            if idx < series_images.len() {
                let priority = if offset <= 2 {
                    Priority::Immediate
                } else if offset <= 5 {
                    Priority::Window
                } else {
                    Priority::Preload
                };

                self.request(series_images[idx].clone(), priority).await;
            }
        }
    }

    /// Cancel all pending requests
    pub async fn cancel_all(&self) {
        let mut queue = self.queue.lock().await;
        for request in queue.drain(..) {
            request.cancel_token.cancel();
        }
        tracing::info!("Cancelled all prefetch requests");
    }

    /// Get number of active downloads
    pub fn active_count(&self) -> usize {
        self.active_count
            .load(std::sync::atomic::Ordering::Relaxed)
    }

    /// Get queue length
    pub async fn queue_length(&self) -> usize {
        self.queue.lock().await.len()
    }
}

/// Background consumer that processes prefetch requests.
/// Reads DICOM pixel data and stores into pixel_cache (L1) + L2 disk.
pub async fn run_prefetch_consumer(
    state: Arc<AppState>,
    mut rx: mpsc::Receiver<PrefetchRequest>,
    max_concurrent: usize,
) {
    let semaphore = Arc::new(Semaphore::new(max_concurrent));

    tracing::info!(max_concurrent, "Prefetch consumer started");

    while let Some(request) = rx.recv().await {
        // Skip if already cancelled
        if request.cancel_token.is_cancelled() {
            continue;
        }

        let sop_uid = request.sop_instance_uid.clone();

        // Skip if already in pixel_cache
        if state.pixel_cache.contains_key(&sop_uid) {
            tracing::debug!(sop_uid = %sop_uid, "Prefetch: already in pixel_cache, skipping");
            continue;
        }

        let state = state.clone();
        let sem = semaphore.clone();
        let cancel = request.cancel_token.clone();

        tokio::spawn(async move {
            let _permit = match sem.acquire().await {
                Ok(p) => p,
                Err(_) => return,
            };

            if cancel.is_cancelled() {
                return;
            }

            // Look up the instance to get file_path + UIDs
            let instance_info = state.get_instance(&sop_uid);
            let (study, series, instance) = match instance_info {
                Some(data) => data,
                None => {
                    tracing::debug!(sop_uid = %sop_uid, "Prefetch: instance not found");
                    return;
                }
            };

            let file_path = match &instance.file_path {
                Some(fp) => fp.clone(),
                None => return,
            };

            // Check L2 disk cache first
            if let Some((data, frame_count, frame_size)) =
                state.cache.load_l2(&study.study_uid, &series.series_uid, &sop_uid)
            {
                tracing::debug!(sop_uid = %sop_uid, "Prefetch: L2 HIT → pixel_cache");
                let pixel_result = dicom::PixelDataResult {
                    data,
                    frame_count,
                    frame_size,
                };
                state.pixel_cache.insert(sop_uid, Arc::new(pixel_result));
                return;
            }

            // Read from DICOM file (blocking I/O)
            let study_uid = study.study_uid.clone();
            let series_uid = series.series_uid.clone();
            let sop = sop_uid.clone();

            let result = tokio::task::spawn_blocking(move || {
                dicom::extract_pixel_data(&file_path)
            })
            .await;

            match result {
                Ok(Ok(extracted)) => {
                    tracing::debug!(sop_uid = %sop, "Prefetch: decoded from DICOM");
                    let arc = Arc::new(extracted);

                    // Store in pixel_cache
                    state.pixel_cache.insert(sop.clone(), arc.clone());

                    // Store in L2 disk (background)
                    let cache = state.cache.clone();
                    let data = arc.data.clone();
                    let fc = arc.frame_count as u32;
                    let fs = arc.frame_size as u64;
                    std::thread::spawn(move || {
                        cache.store_l2(&study_uid, &series_uid, &sop, &data, fc, fs);
                    });
                }
                Ok(Err(e)) => {
                    tracing::warn!(sop_uid = %sop, error = %e, "Prefetch: DICOM decode failed");
                }
                Err(e) => {
                    tracing::error!(error = %e, "Prefetch: task panicked");
                }
            }
        });
    }

    tracing::info!("Prefetch consumer stopped");
}
