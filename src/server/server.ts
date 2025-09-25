import {
    createConnection,
    TextDocuments,
    ProposedFeatures,
    InitializeParams,
    InitializeResult,
    TextDocumentSyncKind,
    Diagnostic,
    DiagnosticSeverity,
    Hover,
    Position,
    Range
} from 'vscode-languageserver/node';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { getLanguageService as getJsonLs, JSONDocument } from 'vscode-json-languageservice';
import { getLanguageService as getYamlLs } from 'yaml-language-server';
import * as YAML from 'yaml';
import * as jsonc from 'jsonc-parser';

import { SchemaLoader } from './schemas/schemasFromPackage';
import { RefGraphBuilder } from './refGraph';
import { VersionDetector } from './version';
import { CustomRuleEngine } from './checks';
import { SettingsManager, ApertureSettings } from './settings';
import { TypeProfileChecker } from './typeProfile';
import { PerformanceManager, DebounceManager, FileSizeManager } from './performance';

// LSP connection and document management
const connection = createConnection(ProposedFeatures.all);
const documents = new TextDocuments(TextDocument);

// Language services - we'll configure these later
let jsonLs: any;
let yamlLs: any;

// Our custom components
let schemaLoader: SchemaLoader;
let refGraph: RefGraphBuilder;
let versionDetector: VersionDetector;
let ruleEngine: CustomRuleEngine;
let settingsManager: SettingsManager;
let typeProfileChecker: TypeProfileChecker;
let performanceManager: PerformanceManager;
let debounceManager: DebounceManager;
let fileSizeManager: FileSizeManager;

let hasConfigurationCapability = false;
let validationTimeouts: Map<string, NodeJS.Timeout> = new Map();

connection.onInitialize((params: InitializeParams): InitializeResult => {
    hasConfigurationCapability = !!(params.capabilities.workspace && params.capabilities.workspace.configuration);
    
    // Initialize our components
    schemaLoader = new SchemaLoader();
    refGraph = new RefGraphBuilder();
    versionDetector = new VersionDetector();
    ruleEngine = new CustomRuleEngine();
    settingsManager = new SettingsManager(connection, hasConfigurationCapability);
    typeProfileChecker = new TypeProfileChecker();
    performanceManager = new PerformanceManager();
    debounceManager = new DebounceManager();
    fileSizeManager = new FileSizeManager();
    
    return {
        capabilities: {
            textDocumentSync: TextDocumentSyncKind.Incremental,
            hoverProvider: true,
            completionProvider: {
                resolveProvider: true
            }
        }
    };
});

// Handle document changes with debouncing
documents.onDidChangeContent(async (change) => {
    const uri = change.document.uri;
    
    // Clear existing timeout for this document
    const existingTimeout = validationTimeouts.get(uri);
    if (existingTimeout) {
        clearTimeout(existingTimeout);
    }
    
    // Get current settings
    const settings = await settingsManager.getSettings();
    
    // Set new timeout
    const timeout = setTimeout(async () => {
        await validateDocument(change.document);
        validationTimeouts.delete(uri);
    }, settings.debounceDelay);
    
    validationTimeouts.set(uri, timeout);
});

documents.onDidClose((e) => {
    // Clear diagnostics when file closes
    connection.sendDiagnostics({ uri: e.document.uri, diagnostics: [] });
});

// Validation pipeline
async function validateDocument(doc: TextDocument) {
    const uri = doc.uri;
    const text = doc.getText();

    // Get current settings
    const settings = await settingsManager.getSettings();
    fileSizeManager.setMaxFileSize(settings.maxFileSize);

    // Check file size limit
    const sizeCheck = fileSizeManager.checkFileSize(doc);
    if (!sizeCheck.isValid) {
        connection.sendDiagnostics({ 
            uri, 
            diagnostics: [{
                severity: DiagnosticSeverity.Warning,
                message: sizeCheck.message!,
                range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } }
            }]
        });
        return;
    }

    // Skip non-JSON/YAML files
    const lang = detectLanguage(uri);
    if (lang === 'other') return;

    let data: any;
    let version: string | null = null;

    try {
        // Parse document
        data = (lang === 'json')
            ? jsonc.parse(text, [], { disallowComments: false, allowTrailingComma: true })
            : YAML.parse(text);

        // Detect OpenAPI version
        const detectedVersion = versionDetector.detectVersion(data);
        version = settings.versionPreference === 'auto' ? detectedVersion : settings.versionPreference;
    } catch (e: any) {
        const diagnostic: Diagnostic = {
            severity: DiagnosticSeverity.Error,
            message: `Parse error: ${e.message ?? e}`,
            range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } }
        };
        connection.sendDiagnostics({ uri, diagnostics: [diagnostic] });
        return;
    }

    const diagnostics: Diagnostic[] = [];

    // 1. Schema-driven validation (if we have a version)
    if (version) {
        try {
            // For now, skip complex schema validation
            // This will be implemented in Phase 3
            console.log(`Detected OpenAPI version: ${version}`);
        } catch (e) {
            // Schema validation failed, but continue with other checks
            console.error('Schema validation error:', e);
        }
    }

    // 2. Custom rule validation (if enabled)
    if (settings.enableCustomRules) {
        try {
            const customDiagnostics = await ruleEngine.validate(doc, data, version as any);
            diagnostics.push(...customDiagnostics);
        } catch (e) {
            console.error('Custom rule validation error:', e);
        }
    }

    // 3. Type profile check (if enabled)
    if (settings.enableTypeProfile && version) {
        try {
            const typeResult = await typeProfileChecker.checkTypeProfile(doc, data, version as any);
            diagnostics.push(...typeResult.diagnostics);
        } catch (e) {
            console.error('Type profile check error:', e);
        }
    }

    // 4. $ref graph validation (if applicable)
    try {
        const graph = await refGraph.buildGraph(doc.uri, data);
        const refDiagnostics = await ruleEngine.validateRefs(graph);
        diagnostics.push(...refDiagnostics);
    } catch (e) {
        console.error('Ref graph validation error:', e);
    }

    // Send all diagnostics
    connection.sendDiagnostics({ uri, diagnostics });
}

// Configure language services with appropriate schemas
// This will be implemented in Phase 3
async function configureLanguageServices(version: string) {
    // TODO: Implement schema configuration
    console.log(`Configuring language services for version: ${version}`);
}

// Hover provider
connection.onHover(async (params): Promise<Hover | null> => {
    const doc = documents.get(params.textDocument.uri);
    if (!doc) return null;
    
    // For now, return a simple hover
    // This will be enhanced in Phase 3
    return {
        contents: {
            kind: 'markdown',
            value: 'OpenAPI document detected'
        }
    };
});

// Helper functions
function detectLanguage(uri: string): 'json' | 'yaml' | 'other' {
    if (uri.endsWith('.json')) return 'json';
    if (uri.endsWith('.yml') || uri.endsWith('.yaml')) return 'yaml';
    return 'other';
}

// Start the server
documents.listen(connection);
connection.listen();
