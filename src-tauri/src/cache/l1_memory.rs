//! L1 Memory Cache
//!
//! In-memory cache using DashMap for concurrent access
//! and LRU eviction policy.

use dashmap::DashMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Instant;

/// Entry stored in L1 cache
struct CacheEntry {
    data: Vec<u8>,
    last_accessed: Instant,
    size: usize,
}

/// Statistics for L1 cache
#[derive(Debug, Clone)]
pub struct L1Stats {
    pub size_bytes: usize,
    pub entry_count: usize,
    pub protected_count: usize,
}

/// L1 Memory Cache with LRU eviction
pub struct L1MemoryCache {
    /// Main data store
    data: DashMap<String, CacheEntry>,
    /// Protected keys that cannot be evicted
    protected: DashMap<String, ()>,
    /// Current total size in bytes
    current_size: AtomicUsize,
    /// Maximum size in bytes
    max_size: usize,
}

impl L1MemoryCache {
    /// Create a new L1 cache with the given maximum size
    pub fn new(max_size_bytes: usize) -> Self {
        tracing::info!(max_size = max_size_bytes, "Creating L1 memory cache");
        Self {
            data: DashMap::new(),
            protected: DashMap::new(),
            current_size: AtomicUsize::new(0),
            max_size: max_size_bytes,
        }
    }

    /// Get an entry from the cache
    ///
    /// Updates last_accessed time for LRU tracking.
    /// Returns a clone of the data.
    pub fn get(&self, key: &str) -> Option<Vec<u8>> {
        self.data.get_mut(key).map(|mut entry| {
            entry.last_accessed = Instant::now();
            entry.data.clone()
        })
    }

    /// Store an entry in the cache
    ///
    /// Will evict entries if necessary to make room.
    pub fn store(&self, key: &str, data: Vec<u8>) {
        let size = data.len();

        // Evict until we have space
        while self.current_size.load(Ordering::Relaxed) + size > self.max_size {
            if !self.evict_one() {
                tracing::warn!(
                    key = %key,
                    size = size,
                    current = self.current_size.load(Ordering::Relaxed),
                    max = self.max_size,
                    "Cannot evict any entries, all protected or empty"
                );
                return;
            }
        }

        // Remove existing entry if present (to update size tracking)
        if let Some((_, old_entry)) = self.data.remove(key) {
            self.current_size.fetch_sub(old_entry.size, Ordering::Relaxed);
        }

        // Insert new entry
        self.data.insert(
            key.to_string(),
            CacheEntry {
                data,
                last_accessed: Instant::now(),
                size,
            },
        );

        self.current_size.fetch_add(size, Ordering::Relaxed);
        tracing::debug!(key = %key, size = size, "Stored in L1 cache");
    }

    /// Protect an entry from eviction
    pub fn protect(&self, key: &str) {
        self.protected.insert(key.to_string(), ());
        tracing::trace!(key = %key, "Protected entry");
    }

    /// Remove protection from an entry
    pub fn unprotect(&self, key: &str) {
        self.protected.remove(key);
        tracing::trace!(key = %key, "Unprotected entry");
    }

    /// Check if an entry is protected
    pub fn is_protected(&self, key: &str) -> bool {
        self.protected.contains_key(key)
    }

    /// Check if cache contains an entry
    pub fn contains(&self, key: &str) -> bool {
        self.data.contains_key(key)
    }

    /// Remove an entry from the cache
    pub fn remove(&self, key: &str) -> bool {
        if let Some((_, entry)) = self.data.remove(key) {
            self.current_size.fetch_sub(entry.size, Ordering::Relaxed);
            self.protected.remove(key);
            tracing::debug!(key = %key, "Removed from L1 cache");
            true
        } else {
            false
        }
    }

    /// Clear all entries from the cache
    pub fn clear(&self) {
        self.data.clear();
        self.protected.clear();
        self.current_size.store(0, Ordering::Relaxed);
        tracing::info!("L1 cache cleared");
    }

    /// Evict one entry using LRU policy
    ///
    /// Returns true if an entry was evicted, false otherwise.
    fn evict_one(&self) -> bool {
        // Find oldest non-protected entry
        let oldest = self
            .data
            .iter()
            .filter(|e| !self.protected.contains_key(e.key()))
            .min_by_key(|e| e.value().last_accessed)
            .map(|e| e.key().clone());

        if let Some(key) = oldest {
            if let Some((_, entry)) = self.data.remove(&key) {
                self.current_size.fetch_sub(entry.size, Ordering::Relaxed);
                tracing::debug!(key = %key, size = entry.size, "Evicted from L1 cache");
                return true;
            }
        }
        false
    }

    /// Get cache statistics
    pub fn stats(&self) -> L1Stats {
        L1Stats {
            size_bytes: self.current_size.load(Ordering::Relaxed),
            entry_count: self.data.len(),
            protected_count: self.protected.len(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_store_and_retrieve() {
        let cache = L1MemoryCache::new(1024);
        let data = vec![1, 2, 3, 4, 5];

        cache.store("key1", data.clone());

        assert_eq!(cache.get("key1"), Some(data));
        assert!(cache.contains("key1"));
    }

    #[test]
    fn test_cache_miss() {
        let cache = L1MemoryCache::new(1024);

        assert_eq!(cache.get("nonexistent"), None);
        assert!(!cache.contains("nonexistent"));
    }

    #[test]
    fn test_eviction_respects_protection() {
        let cache = L1MemoryCache::new(10); // Very small

        cache.store("key1", vec![1, 2, 3, 4, 5]);
        cache.protect("key1");
        cache.store("key2", vec![6, 7, 8, 9, 10]);

        // key1 should still exist because it's protected
        assert!(cache.get("key1").is_some());
    }

    #[test]
    fn test_remove() {
        let cache = L1MemoryCache::new(1024);

        cache.store("key1", vec![1, 2, 3]);
        assert!(cache.contains("key1"));

        cache.remove("key1");
        assert!(!cache.contains("key1"));
    }

    #[test]
    fn test_clear() {
        let cache = L1MemoryCache::new(1024);

        cache.store("key1", vec![1, 2, 3]);
        cache.store("key2", vec![4, 5, 6]);

        cache.clear();

        assert!(!cache.contains("key1"));
        assert!(!cache.contains("key2"));
        assert_eq!(cache.stats().entry_count, 0);
    }

    #[test]
    fn test_stats() {
        let cache = L1MemoryCache::new(1024);

        cache.store("key1", vec![1, 2, 3, 4, 5]);
        cache.protect("key1");

        let stats = cache.stats();
        assert_eq!(stats.entry_count, 1);
        assert_eq!(stats.size_bytes, 5);
        assert_eq!(stats.protected_count, 1);
    }
}
