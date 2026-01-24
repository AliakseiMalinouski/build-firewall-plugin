import fs from 'fs';
import path from 'path';
import { Compiler, RspackPluginInstance } from "@rspack/core";

/**
 * @type for plugin input options
 */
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
    /**
     * type of output
     */
    outputType?: 'default' | 'object';
};
/**
 * @type for rules map
 */
type RulesMap = {
    layers: string[];
    rules: Record<string, typeof settings>;
    mode: Options['mode'];
};
/**
 * @type for inner plugin config options
 */
type InnerOptions = { 
    layers: RulesMap['layers'];
    rules: Record<string, typeof settings>
};
/**
 * empty settings of modules rules map
 */
const settings: Record<'allow' | 'deny', string[]> = {
    allow: [],
    deny: [],
} as const;
/**
 * empty template of project rules map
 */
const template = {
    layers: [] as string[],
    rules: {
        services: settings,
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
const isValidSchema = (v: unknown): v is RulesMap => {
    return (
        !!v && typeof v === 'object' &&
        'layers' in v && 'rules' in v && 'mode' in v &&
        Array.isArray(v.layers) &&
        v.layers.every((l: unknown) => typeof l === 'string') &&
        !!v.rules && typeof v.rules === 'object' &&
        Object.values(v.rules).every(
        (r: unknown) =>
            !!r &&
            typeof r === 'object' &&
            'deny' in r && 'allow' in r &&
            Array.isArray(r.allow) &&
            Array.isArray(r.deny)
        ) && (v.mode === 'warn' || v.mode === 'error')
  );
};
/**
 * @type params for prepareOutput function
 */
type PrepareOutputParams = {
    /**
     * how many modules have checked;
     */
    modules: number;
    /**
     * how many warnings have received
     */
    warnings: number;
    /**
     * total amount of modules in final build
     */
    total: number;
    /**
     * what kind and how many layers have checked
     */
    layers: {
        amount: number;
        items: string[];
    };
};
/**
 * @function resolveLayer normilizes module resource
 */
function resolveLayer(resource: string, layers: string[]) {
  const normalized = resource.replace(/\\/g, '/');

  for (const layer of layers) {
    if (normalized.includes(`/src/${layer}/`)) {
      return layer;
    }
  }

  return null;
}
/**
 * @function prepareOutput is for object type output
 */
function prepareOutput (params: PrepareOutputParams) {
    return {
        plugin: 'Build Firewall Plugin',
        message_type: 'output',
        hooks: ['thisCompilation', 'finishModules'],
        warnings: params.warnings,
        modules_checked: params.modules,
        total_modules: params.total,
        layers: {
            amount: params.layers.amount,
            kind: params.layers.items,
        },
    };
};
export class BuildFirewallPlugin implements RspackPluginInstance {

    private readonly config: Required<Options> & InnerOptions = {
        path: '',
        exceptions,
        report: false,
        generateFile: false,
        mode: template.mode,
        outputType: 'default',
        layers: template.layers,
        rules: template.rules,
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
                console.log('[Build Firewall Plugin] Starting...');
                /**
                 * Creating or Validating a rules file
                 */

                const pathToFile = path.resolve(compiler.context, this.config.name);
                if(!this.config.path) {
                    try {
                        fs.writeFileSync(pathToFile, JSON.stringify(template));
                        this.shouldRunAgain = true;
                        this.config.path = pathToFile;
                        console.log(`[Build Firewall Plugin] Created a template of ${this.config.name} file successfully`);
                        console.log(`[Build Firewall Plugin] Check and edit a ${this.config.name} file if it is not passing for your project \n`);
                    }
                    catch (e) {
                        console.error(`[Build Firewall Plugin] Could not create a rules file: \n ${e}`);
                        return;
                    };
                }
                else {
                    try {
                        const rawFile = fs.readFileSync(pathToFile).toString();
                        const extention = path.extname(pathToFile);

                        const isJSON = extention.endsWith('.json');
                        if(!isJSON) {
                            console.error(`[Build Firewall Plugin] Your ${this.config.name} file is not a JSON \n`);
                            return;
                        };

                        if(rawFile.length < 0) {
                            console.error(`[Build Firewall Plugin] Your ${this.config.name} file is empty \n`);
                            return;
                        };

                        const parsedFile: unknown = JSON.parse(rawFile);
                        const isObject = typeof parsedFile === 'object';
                        if(!isObject) {
                            console.error(`[Build Firewall Plugin] Your ${this.config.name} file value is not an object \n`);
                            return;
                        };

                        const hasValidSchema = isValidSchema(parsedFile);
                        if(!hasValidSchema) {
                            console.error(`[Build Firewall Plugin] Your ${this.config.name} file value is not valid schema, it has to be like this: \n 
                            ${JSON.stringify({
                                layers: [],
                                rules: {
                                    layer_name: {
                                        allow: [],
                                        deny: [],
                                    },
                                },
                                mode: 'warn'
                            })}
                            \n`);
                            return;
                        };

                        this.config.rules = parsedFile.rules;
                        this.config.layers = parsedFile.layers;
                        this.config.mode = parsedFile.mode || 'warn';

                        console.log(`[Build Firewall Plugin] Your ${this.config.name} file is valid! \n`);
                    } 
                    catch (e) {
                        console.error(`[Build Firewall Plugin] Error while validating your ${this.config.name} file \n ${e} \n`);
                        return;
                    };
                };

                if(this.shouldRunAgain) return;

                /**
                 * plugin logic
                 */
                
                let checkedModules = 0;
                let warningsAmount = 0;
                let totalModules = Array.from(modules).length;
                const outputLayers = Object.keys(this.config.layers);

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

                        const rules = this.config.rules[fromLayer];
                        if (!rules) continue;

                        const isDenied = rules.deny.includes(toLayer);
                        const hasAllow = rules.allow.length > 0;
                        const isAllowed = !hasAllow || rules.allow.includes(toLayer);

                        checkedModules++;

                        if (isDenied || !isAllowed) {
                            seen.add(moduleKey);

                            warningsAmount++;

                            if(this.config.outputType === 'default') {
                                console.log(
                                    `\n [Build Firewall Plugin] Module ${fromResource} imports forbidden module ${toModuleResource} \n`
                                );
                            }
                        }
                    }
                }

                if(this.config.outputType === 'object') {
                    const output = prepareOutput({
                        total: totalModules,
                        modules: checkedModules,
                        warnings: warningsAmount,
                        layers: {
                            items: outputLayers,
                            amount: outputLayers.length,
                        },
                    });
                    console.log(JSON.stringify(output, null, 2));
                }
            });
        });
    };
};
