import fs from 'fs';
import { Compiler, RspackPluginInstance } from "@rspack/core";
import path from 'path';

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
    /**
     * What kind of logs you will get
     */
    mode?: 'error' | 'warn';
};
/**
 * empty settings of modules rules
 */
const settings = {
    allow: [],
    deny: [],
} as const;
/**
 * empty template of project rules
 */
const template = {
    layers: {
        ui: settings,
        lib: settings,
        hooks: settings,
        pages: settings,
        models: settings,
        widgets: settings,
        services: settings,
        components: settings,
        declarations: settings,
    },
    mode: 'warn',
} as const;
/**
 * @type of guard fn to validate received file by path
 */
type GuardExpectation = {
    layers: {
        [key: string]: typeof settings;
    };
    mode: Options['mode'];
};
/**
 * @function guard to validate received file by path
 */
const isValidSchema = (value: object): value is GuardExpectation => (
    'mode' in value &&
    'layers' in value && 
    typeof value.layers === 'object' &&
    Object.keys(value.layers ?? {}).length > 0 &&
    (value.mode === 'warn' || value.mode === 'error') &&
    Object.entries(value.layers ?? {}).every(([_, layer]) => 
        typeof layer === 'object' && 'allow' in layer && 'deny' in layer 
            && Array.isArray(layer.allow) && Array.isArray(layer.deny))
); 
export class BuildFirewallPlugin implements RspackPluginInstance {

    private readonly config: Required<Options> = {
        path: '',
        mode: 'warn',
        report: false,
        generateFile: false,
        name: 'build-firewall-plugin.rules.json',
    };

    constructor (options?: Options) {
        this.config = { ...this.config, ...(Boolean(options) && { ...options }) };
    };

    apply (compiler: Compiler) {
        compiler.hooks.thisCompilation.tap('BuildFirewallPluginThisCompilation', (compilation) => {
            compilation.hooks.finishModules.tap('BuildFirewallPluginThisCompilationFinishModules', (modules) => {
                /**
                 * Creating or Validating a rules file
                 */
                if(!this.config.path) {
                    try {
                        const pathToFile = path.resolve(__dirname, this.config.name);
                        fs.writeFileSync(pathToFile, JSON.stringify(template));
                        console.log(`Created a template of ${this.config.name} file successfully`);
                    }
                    catch (e) {
                        console.error(`Could not create a rules file: \n ${e}`);
                        return;
                    };
                }
                else {
                    try {
                        const pathToFile = path.resolve(__dirname, this.config.name);
                        const rawFile = fs.readFileSync(pathToFile).toString();
                        const extention = path.extname(pathToFile);

                        const isJSON = extention.endsWith('.json');
                        if(!isJSON) {
                            console.error(`Your ${this.config.name} file is not a JSON`);
                            return;
                        };

                        if(rawFile.length < 0) {
                            console.error(`Your ${this.config.name} file is empty`);
                            return;
                        };

                        const parsedFile: unknown = JSON.parse(rawFile);
                        const isObject = typeof parsedFile === 'object';
                        if(!isObject) {
                            console.error(`Your ${this.config.name} file value is not an object`);
                            return;
                        };

                        const hasValidSchema = isValidSchema(parsedFile as object);
                        if(!hasValidSchema) {
                            console.error(`Your ${this.config.name} file value is not valid schema, it has to be like this: \n 
                                { 
                                    layers: { 
                                        [name]: { allow: [], deny: [] },
                                        mode: 'warn'
                                    } 
                                }
                            `);
                            return;
                        };

                        console.log(`Your ${this.config.name} file is valid!`);
                    } 
                    catch (e) {
                        console.error(`Error while validating your ${this.config.name} file \n ${e}`);
                        return;
                    };
                };
            });
        });
    };
};
