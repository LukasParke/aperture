import { TextDocument } from 'vscode-languageserver';

export interface CacheEntry<T> {
    value: T;
    timestamp: number;
    version: number;
}

export class PerformanceManager {
    private documentCache: Map<string, CacheEntry<any>> = new Map();
    private schemaCache: Map<string, any> = new Map();
    private rangeCache: Map<string, any> = new Map();
    private maxCacheSize: number = 100;
    private cacheTimeout: number = 5 * 60 * 1000; // 5 minutes

    constructor() {
        // Clean up cache periodically
        setInterval(() => {
            this.cleanupCache();
        }, 60000); // Every minute
    }

    getCachedDocument(uri: string, version: number): any | null {
        const entry = this.documentCache.get(uri);
        if (entry && entry.version === version && this.isCacheValid(entry)) {
            return entry.value;
        }
        return null;
    }

    setCachedDocument(uri: string, version: number, data: any): void {
        this.documentCache.set(uri, {
            value: data,
            timestamp: Date.now(),
            version
        });
        this.enforceCacheLimit();
    }

    getCachedSchema(schemaKey: string): any | null {
        return this.schemaCache.get(schemaKey) || null;
    }

    setCachedSchema(schemaKey: string, schema: any): void {
        this.schemaCache.set(schemaKey, schema);
    }

    getCachedRanges(uri: string): any | null {
        return this.rangeCache.get(uri) || null;
    }

    setCachedRanges(uri: string, ranges: any): void {
        this.rangeCache.set(uri, ranges);
    }

    private isCacheValid(entry: CacheEntry<any>): boolean {
        return Date.now() - entry.timestamp < this.cacheTimeout;
    }

    private cleanupCache(): void {
        const now = Date.now();
        const keysToDelete: string[] = [];

        for (const [key, entry] of this.documentCache.entries()) {
            if (now - entry.timestamp > this.cacheTimeout) {
                keysToDelete.push(key);
            }
        }

        for (const key of keysToDelete) {
            this.documentCache.delete(key);
        }
    }

    private enforceCacheLimit(): void {
        if (this.documentCache.size > this.maxCacheSize) {
            // Remove oldest entries
            const entries = Array.from(this.documentCache.entries())
                .sort((a, b) => a[1].timestamp - b[1].timestamp);
            
            const toRemove = entries.slice(0, entries.length - this.maxCacheSize);
            for (const [key] of toRemove) {
                this.documentCache.delete(key);
            }
        }
    }

    clearCache(): void {
        this.documentCache.clear();
        this.schemaCache.clear();
        this.rangeCache.clear();
    }

    getCacheStats(): { documentCache: number; schemaCache: number; rangeCache: number } {
        return {
            documentCache: this.documentCache.size,
            schemaCache: this.schemaCache.size,
            rangeCache: this.rangeCache.size
        };
    }
}

export class DebounceManager {
    private timeouts: Map<string, NodeJS.Timeout> = new Map();
    private defaultDelay: number = 300;

    debounce<T extends any[]>(
        key: string,
        fn: (...args: T) => void,
        delay: number = this.defaultDelay
    ): (...args: T) => void {
        return (...args: T) => {
            const existingTimeout = this.timeouts.get(key);
            if (existingTimeout) {
                clearTimeout(existingTimeout);
            }

            const timeout = setTimeout(() => {
                fn(...args);
                this.timeouts.delete(key);
            }, delay);

            this.timeouts.set(key, timeout);
        };
    }

    cancel(key: string): void {
        const timeout = this.timeouts.get(key);
        if (timeout) {
            clearTimeout(timeout);
            this.timeouts.delete(key);
        }
    }

    cancelAll(): void {
        for (const timeout of this.timeouts.values()) {
            clearTimeout(timeout);
        }
        this.timeouts.clear();
    }
}

export class FileSizeManager {
    private maxFileSize: number = 5 * 1024 * 1024; // 5MB default

    constructor(maxFileSizeMB: number = 5) {
        this.maxFileSize = maxFileSizeMB * 1024 * 1024;
    }

    checkFileSize(document: TextDocument): { isValid: boolean; sizeMB: number; message?: string } {
        const text = document.getText();
        const sizeBytes = Buffer.byteLength(text, 'utf8');
        const sizeMB = sizeBytes / (1024 * 1024);

        if (sizeBytes > this.maxFileSize) {
            return {
                isValid: false,
                sizeMB,
                message: `File size (${sizeMB.toFixed(1)}MB) exceeds limit (${this.maxFileSize / (1024 * 1024)}MB). Validation skipped.`
            };
        }

        return {
            isValid: true,
            sizeMB
        };
    }

    setMaxFileSize(maxFileSizeMB: number): void {
        this.maxFileSize = maxFileSizeMB * 1024 * 1024;
    }
}
