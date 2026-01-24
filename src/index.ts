import fs from 'fs';
import path from 'path';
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
    /**
     * What kind of logs you will get
     */
    mode?: 'error' | 'warn';
    /**
     * exceptions that will not be checked, plugin already has a default value:
     * 
     * node_modules, assets, images, types, intefaces, styles file and directories
     */
    exceptions?: string[];
};
/**
 * empty settings of modules rules map
 */
const settings: Record<'allow' | 'deny', string[]> = {
    allow: [],
    deny: [],
} as const;
/**
 * type for rules map
 */
type RulesMap = {
    layers: Record<string, typeof settings>;
    mode: Options['mode'];
};
/**
 * empty template of project rules map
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
 * dependecies exceptions
 */
const exceptions = ['node_modules', 'assets', '.css', '.scss', 'styles', 'style', 'images', 'types', 'type', 'inteface', 'intefaces'];
/**
 * @function guard validates received file by path
 */
const isValidSchema = (value: unknown): value is RulesMap => (
    !!value &&
    typeof value === 'object' &&
    'mode' in value &&
    'layers' in value && 
    typeof value.layers === 'object' &&
    Object.keys(value.layers ?? {}).length > 0 &&
    (value.mode === 'warn' || value.mode === 'error') &&
    Object.entries(value.layers ?? {}).every(([_, layer]) => 
        typeof layer === 'object' && 'allow' in layer && 'deny' in layer 
            && Array.isArray(layer.allow) && Array.isArray(layer.deny))
); 
/**
 * @function resolveLayer normilize module resource
 */
function resolveLayer(resource: string, layers: Record<string, unknown>) {
  const normalized = resource.replace(/\\/g, '/');

  for (const layer of Object.keys(layers)) {
    if (normalized.includes(`/src/${layer}/`)) {
      return layer;
    }
  }

  return null;
}

export class BuildFirewallPlugin implements RspackPluginInstance {

    private readonly config: Required<Options> & { layers: RulesMap['layers'] } = {
        path: '',
        exceptions,
        report: false,
        generateFile: false,
        mode: template.mode,
        layers: template.layers,
        name: 'build-firewall-plugin.rules.json',
    };

    private shouldRunAgain: boolean = false;

    constructor (options?: Options) {
        this.config = { ...this.config, ...(Boolean(options) && { ...options }) };
    };

    apply (compiler: Compiler) {

        this.shouldRunAgain = false;

        compiler.hooks.thisCompilation.tap('BuildFirewallPluginThisCompilation', (compilation) => {
            compilation.hooks.finishModules.tap('BuildFirewallPluginThisCompilationFinishModules', (modules) => {
                /**
                 * Creating or Validating a rules file
                 */
                if(!this.config.path) {
                    try {
                        const pathToFile = path.resolve(compiler.context, this.config.name);
                        fs.writeFileSync(pathToFile, JSON.stringify(template));
                        this.shouldRunAgain = true;
                        this.config.path = pathToFile;
                        console.log(`[Build Firewall Plugin] Created a template of ${this.config.name} file successfully`);
                        console.log(`[Build Firewall Plugin] Check and edit a ${this.config.name} file if it is not passing for your project`);
                    }
                    catch (e) {
                        console.error(`[Build Firewall Plugin] Could not create a rules file: \n ${e}`);
                        return;
                    };
                }
                else {
                    try {
                        const pathToFile = path.resolve(compiler.context, this.config.name);
                        const rawFile = fs.readFileSync(pathToFile).toString();
                        const extention = path.extname(pathToFile);

                        const isJSON = extention.endsWith('.json');
                        if(!isJSON) {
                            console.error(`[Build Firewall Plugin] Your ${this.config.name} file is not a JSON`);
                            return;
                        };

                        if(rawFile.length < 0) {
                            console.error(`[Build Firewall Plugin] Your ${this.config.name} file is empty`);
                            return;
                        };

                        const parsedFile: unknown = JSON.parse(rawFile);
                        const isObject = typeof parsedFile === 'object';
                        if(!isObject) {
                            console.error(`[Build Firewall Plugin] Your ${this.config.name} file value is not an object`);
                            return;
                        };

                        const hasValidSchema = isValidSchema(parsedFile);
                        if(!hasValidSchema) {
                            console.error(`[Build Firewall Plugin] Your ${this.config.name} file value is not valid schema, it has to be like this: \n 
                                { 
                                    layers: { 
                                        [name]: { allow: [], deny: [] },
                                        mode: 'warn'
                                    } 
                                }
                            `);
                            return;
                        };

                        this.config.layers = parsedFile.layers;
                        this.config.mode = parsedFile.mode || 'warn';

                        console.log(`[Build Firewall Plugin] Your ${this.config.name} file is valid!`);
                    } 
                    catch (e) {
                        console.error(`[Build Firewall Plugin] Error while validating your ${this.config.name} file \n ${e}`);
                        return;
                    };
                };

                if(this.shouldRunAgain) return;

                /**
                 * plugin logic
                 */
                for (const module of modules) {
                    const fromResource = module.nameForCondition();
                    if (!fromResource) continue;

                    const fromLayer = resolveLayer(fromResource, this.config.layers);
                    if (!fromLayer) continue;

                    const seen = new Set();

                    for (const dependency of module.dependencies) {
                        const toModule = compilation.moduleGraph.getModule(dependency);
                        const toModuleResource = toModule?.nameForCondition();
                        if (!toModuleResource) continue;

                        const moduleKey = `${fromResource}::${toModuleResource}`;
                        const hasLogged = seen.has(moduleKey);

                        if(hasLogged) continue;

                        const isException = this.config.exceptions.some(e => toModuleResource.includes(e));
                        if (isException) {
                            continue;
                        }

                        const toLayer = resolveLayer(toModuleResource, this.config.layers);
                        if (!toLayer) continue;

                        const selfImport = fromLayer === toLayer && fromResource === toModuleResource;
                        if (selfImport) {
                            continue;
                        }

                        const rules = this.config.layers[fromLayer];
                        if (!rules) continue;

                        const isDenied = rules.deny.includes(toLayer);
                        const hasAllow = rules.allow.length > 0;
                        const isAllowed = !hasAllow || rules.allow.includes(toLayer);

                        if (isDenied || !isAllowed) {
                            seen.add(moduleKey);
                            console.log(
                                `[Build Firewall Plugin] Module ${toModuleResource} is not allowed to import in ${fromResource}`
                            );
                        }
                    }
                }
            });
        });
    };
};
