import * as path from 'path';
import * as fs from 'fs';
import * as YAML from 'yaml';
import * as jsonc from 'jsonc-parser';

export interface RefGraph {
    docs: Map<string, any>;
    edges: Array<{ from: string; to: string; ref: string }>;
}

export class RefGraphBuilder {
    private cache: Map<string, any> = new Map();
    private visited: Set<string> = new Set();

    async buildGraph(uri: string, data: any): Promise<RefGraph> {
        const docs = new Map<string, any>();
        const edges: Array<{ from: string; to: string; ref: string }> = [];

        // Start with the root document
        docs.set(uri, data);
        this.visited.clear();

        // Recursively resolve all $refs
        await this.resolveRefs(uri, data, docs, edges);

        return { docs, edges };
    }

    private async resolveRefs(
        currentUri: string, 
        data: any, 
        docs: Map<string, any>, 
        edges: Array<{ from: string; to: string; ref: string }>
    ): Promise<void> {
        if (this.visited.has(currentUri)) {
            return; // Avoid circular references
        }
        this.visited.add(currentUri);

        const refs = this.findRefs(data);
        
        for (const ref of refs) {
            try {
                const resolvedUri = this.resolveRef(currentUri, ref);
                
                if (resolvedUri && resolvedUri !== currentUri) {
                    // Record the edge
                    edges.push({ from: currentUri, to: resolvedUri, ref });
                    
                    // Load the referenced document if not already loaded
                    if (!docs.has(resolvedUri)) {
                        const refData = await this.loadDocument(resolvedUri);
                        docs.set(resolvedUri, refData);
                        
                        // Recursively resolve refs in the referenced document
                        await this.resolveRefs(resolvedUri, refData, docs, edges);
                    }
                }
            } catch (e) {
                console.warn(`Failed to resolve ref "${ref}" from ${currentUri}:`, e);
            }
        }
    }

    private findRefs(data: any): string[] {
        const refs: string[] = [];
        
        if (typeof data === 'object' && data !== null) {
            if (Array.isArray(data)) {
                for (const item of data) {
                    refs.push(...this.findRefs(item));
                }
            } else {
                for (const [key, value] of Object.entries(data)) {
                    if (key === '$ref' && typeof value === 'string') {
                        refs.push(value);
                    } else {
                        refs.push(...this.findRefs(value));
                    }
                }
            }
        }
        
        return refs;
    }

    private resolveRef(baseUri: string, ref: string): string | null {
        // Handle same-document fragments (ignore these)
        if (ref.startsWith('#')) {
            return null;
        }

        // Handle HTTP(S) refs (skip for now)
        if (ref.startsWith('http://') || ref.startsWith('https://')) {
            return null;
        }

        // Handle relative paths
        if (ref.startsWith('./') || ref.startsWith('../') || !ref.startsWith('/')) {
            const baseDir = path.dirname(this.uriToPath(baseUri));
            const resolvedPath = path.resolve(baseDir, ref);
            return this.pathToUri(resolvedPath);
        }

        // Handle absolute paths
        if (ref.startsWith('/')) {
            return this.pathToUri(ref);
        }

        return null;
    }

    private async loadDocument(uri: string): Promise<any> {
        if (this.cache.has(uri)) {
            return this.cache.get(uri);
        }

        const filePath = this.uriToPath(uri);
        
        try {
            const content = fs.readFileSync(filePath, 'utf8');
            let parsed: any;
            
            if (uri.endsWith('.json')) {
                parsed = jsonc.parse(content, [], { 
                    disallowComments: false, 
                    allowTrailingComma: true 
                });
            } else if (uri.endsWith('.yaml') || uri.endsWith('.yml')) {
                parsed = YAML.parse(content);
            } else {
                throw new Error(`Unsupported file type: ${uri}`);
            }
            
            this.cache.set(uri, parsed);
            return parsed;
        } catch (e) {
            throw new Error(`Failed to load document ${uri}: ${e}`);
        }
    }

    private uriToPath(uri: string): string {
        if (uri.startsWith('file://')) {
            return uri.substring(7);
        }
        return uri;
    }

    private pathToUri(filePath: string): string {
        return `file://${filePath}`;
    }
}
