import { Compiler, RspackPluginInstance } from "@rspack/core";

type Options = {
    /**
     * Path to your JSON file with project rules
     */
    path: string;
    /**
     * Generate a template JSON files with project rules
     */
    generateFile?: boolean;
    /**
     * Name of your JSON file with project rules
     */
    name?: string;
    /**
     * Generate a JSON file with latest report of checking your project
     * will be added to .gitignore if this file is in your project
     */
    report?: boolean;
};

export class BuildFirewallPlugin implements RspackPluginInstance {

    private readonly config: Options = {
        path: '',
        report: false,
        generateFile: false,
        name: 'build-firewall-plugin.rules.json',
    };

    constructor (options?: Options) {
        this.config = { ...this.config, ...(Boolean(options) && { ...options }) };
    };

    apply (_: Compiler) {};
};
