import { TextDocument, Position, Range } from 'vscode-languageserver';
import * as jsonc from 'jsonc-parser';
import * as YAML from 'yaml';

export interface RangeMapping {
    pointer: string;
    range: Range;
}

export class RangeMapper {
    private document: TextDocument;
    private mappings: Map<string, Range> = new Map();

    constructor(document: TextDocument) {
        this.document = document;
        this.buildMappings();
    }

    private buildMappings(): void {
        const text = this.document.getText();
        const uri = this.document.uri;

        if (uri.endsWith('.json')) {
            this.buildJsonMappings(text);
        } else if (uri.endsWith('.yaml') || uri.endsWith('.yml')) {
            this.buildYamlMappings(text);
        }
    }

    private buildJsonMappings(text: string): void {
        try {
            const tree = jsonc.parseTree(text);
            if (tree) {
                this.traverseJsonNode(tree, '');
            }
        } catch (e) {
            console.error('Failed to parse JSON for range mapping:', e);
        }
    }

    private traverseJsonNode(node: jsonc.Node, path: string): void {
        const pointer = path || '/';
        const range = this.jsonNodeToRange(node);
        this.mappings.set(pointer, range);

        if (node.type === 'object') {
            for (const property of node.children || []) {
                if (property.type === 'property') {
                    const key = property.children?.[0];
                    const value = property.children?.[1];
                    
                    if (key && value) {
                        const keyText = this.document.getText().substring(key.offset, key.offset + key.length);
                        const cleanKey = keyText.replace(/^["']|["']$/g, ''); // Remove quotes
                        const newPath = `${path}/${cleanKey}`;
                        this.traverseJsonNode(value, newPath);
                    }
                }
            }
        } else if (node.type === 'array') {
            for (let i = 0; i < (node.children?.length || 0); i++) {
                const child = node.children?.[i];
                if (child) {
                    const newPath = `${path}/${i}`;
                    this.traverseJsonNode(child, newPath);
                }
            }
        }
    }

    private jsonNodeToRange(node: jsonc.Node): Range {
        const start = this.document.positionAt(node.offset);
        const end = this.document.positionAt(node.offset + node.length);
        return { start, end };
    }

    private buildYamlMappings(text: string): void {
        try {
            const doc = YAML.parseDocument(text);
            if (doc && doc.contents) {
                this.traverseYamlNode(doc.contents, '');
            }
        } catch (e) {
            console.error('Failed to parse YAML for range mapping:', e);
        }
    }

    private traverseYamlNode(node: any, path: string): void {
        const pointer = path || '/';
        
        // Get range from YAML node if it has location info
        if (node.range) {
            const start = this.document.positionAt(node.range[0]);
            const end = this.document.positionAt(node.range[1]);
            this.mappings.set(pointer, { start, end });
        }

        if (node.type === 'MAP') {
            for (const item of node.items || []) {
                if (item.key && item.value) {
                    const keyText = item.key.toString();
                    const newPath = `${path}/${keyText}`;
                    this.traverseYamlNode(item.value, newPath);
                }
            }
        } else if (node.type === 'SEQ') {
            for (let i = 0; i < (node.items?.length || 0); i++) {
                const item = node.items?.[i];
                if (item) {
                    const newPath = `${path}/${i}`;
                    this.traverseYamlNode(item, newPath);
                }
            }
        }
    }

    getRangeForPointer(pointer: string): Range | null {
        return this.mappings.get(pointer) || null;
    }

    getRangeForPath(path: string[]): Range | null {
        const pointer = '/' + path.join('/');
        return this.getRangeForPointer(pointer);
    }

    getAllMappings(): RangeMapping[] {
        return Array.from(this.mappings.entries()).map(([pointer, range]) => ({
            pointer,
            range
        }));
    }

    // Helper method to get a safe range (fallback to top of document)
    getSafeRange(): Range {
        return {
            start: { line: 0, character: 0 },
            end: { line: 0, character: 1 }
        };
    }
}
