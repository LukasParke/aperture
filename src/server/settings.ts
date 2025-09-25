import { Connection } from 'vscode-languageserver';

export interface ApertureSettings {
    versionPreference: 'auto' | '3.2' | '3.1' | '3.0' | '2.0';
    enableTypeProfile: boolean;
    enableCustomRules: boolean;
    maxFileSize: number; // in MB
    debounceDelay: number; // in ms
}

export const DEFAULT_SETTINGS: ApertureSettings = {
    versionPreference: 'auto',
    enableTypeProfile: false,
    enableCustomRules: true,
    maxFileSize: 5, // 5MB
    debounceDelay: 300 // 300ms
};

export class SettingsManager {
    private connection: Connection;
    private settings: ApertureSettings = DEFAULT_SETTINGS;
    private hasConfigurationCapability: boolean = false;

    constructor(connection: Connection, hasConfigurationCapability: boolean) {
        this.connection = connection;
        this.hasConfigurationCapability = hasConfigurationCapability;
    }

    async getSettings(): Promise<ApertureSettings> {
        if (!this.hasConfigurationCapability) {
            return this.settings;
        }

        try {
            const result = await this.connection.workspace.getConfiguration({
                section: 'openapiLsp'
            });

            if (result) {
                this.settings = {
                    versionPreference: result.versionPreference ?? DEFAULT_SETTINGS.versionPreference,
                    enableTypeProfile: result.enableTypeProfile ?? DEFAULT_SETTINGS.enableTypeProfile,
                    enableCustomRules: result.enableCustomRules ?? DEFAULT_SETTINGS.enableCustomRules,
                    maxFileSize: result.maxFileSize ?? DEFAULT_SETTINGS.maxFileSize,
                    debounceDelay: result.debounceDelay ?? DEFAULT_SETTINGS.debounceDelay
                };
            }
        } catch (error) {
            console.error('Failed to get settings:', error);
        }

        return this.settings;
    }

    async updateSettings(newSettings: Partial<ApertureSettings>): Promise<void> {
        this.settings = { ...this.settings, ...newSettings };
    }

    getCurrentSettings(): ApertureSettings {
        return this.settings;
    }
}
