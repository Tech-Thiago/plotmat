import type { AnyTechniqueModule, TechniqueModule } from '../core/types/index.ts';
import { electromagModule } from './electromag/index.ts';
import { electrochemModule } from './electrochem/index.ts';
import { eprModule } from './epr/index.ts';
import { ftirModule } from './ftir/index.ts';
import { luminescenceModule } from './luminescence/index.ts';
import { mechtestsModule } from './mechtests/index.ts';
import { ramanModule } from './raman/index.ts';
import { rheologyModule } from './rheology/index.ts';
import { tensileModule } from './tensile/index.ts';
import { thermalModule } from './thermal/index.ts';
import { tmadtaModule } from './tmadta/index.ts';
import { tribologyModule } from './tribology/index.ts';
import { uvvisModule } from './uvvis/index.ts';
import { viscometryModule } from './viscometry/index.ts';
import { xrdModule } from './xrd/index.ts';
import { xyfitModule } from './xyfit/index.ts';

/**
 * Interface do registro central de técnicas experimentais disponíveis na plataforma.
 */
export interface TechniqueRegistry {
  /** Registra um novo módulo de técnica, rejeitando identificadores duplicados. */
  register<TInput, TParams, TResult>(
    module: TechniqueModule<TInput, TParams, TResult>,
  ): void;
  /** Recupera um módulo registrado pelo seu identificador único. */
  get<TInput = unknown, TParams = unknown, TResult = unknown>(
    id: string,
  ): TechniqueModule<TInput, TParams, TResult> | undefined;
  /** Verifica se uma técnica está registrada pelo seu identificador. */
  has(id: string): boolean;
  /** Lista todos os módulos registrados na ordem de inserção. */
  list(): readonly AnyTechniqueModule[];
  /** Lista os identificadores de todas as técnicas registradas. */
  listIds(): string[];
}

/**
 * Cria uma instância isolada do registro modular de técnicas.
 */
export function createTechniqueRegistry(
  initialModules: readonly AnyTechniqueModule[] = [],
): TechniqueRegistry {
  const modules = new Map<string, AnyTechniqueModule>();

  const register: TechniqueRegistry['register'] = (module) => {
    if (modules.has(module.id)) {
      throw new Error(`A técnica "${module.id}" já está registrada.`);
    }
    modules.set(module.id, module);
  };

  for (const module of initialModules) {
    register(module);
  }

  return {
    register,
    get: <TInput = unknown, TParams = unknown, TResult = unknown>(id: string) =>
      modules.get(id) as TechniqueModule<TInput, TParams, TResult> | undefined,
    has: (id: string) => modules.has(id),
    list: () => Array.from(modules.values()),
    listIds: () => Array.from(modules.keys()),
  };
}

/**
 * Instância padrão do registro da aplicação com as técnicas nativas pré-carregadas.
 */
export const techniqueRegistry = createTechniqueRegistry([
  tensileModule,
  uvvisModule,
  xrdModule,
  ftirModule,
  ramanModule,
  luminescenceModule,
  thermalModule,
  tmadtaModule,
  rheologyModule,
  viscometryModule,
  eprModule,
  tribologyModule,
  xyfitModule,
  mechtestsModule,
  electromagModule,
  electrochemModule,
]);

/**
 * Registra uma técnica no registro padrão da aplicação.
 */
export function registerTechnique<TInput, TParams, TResult>(
  module: TechniqueModule<TInput, TParams, TResult>,
): void {
  techniqueRegistry.register(module);
}

/**
 * Obtém uma técnica registrada no registro padrão da aplicação.
 */
export function getTechnique<
  TInput = unknown,
  TParams = unknown,
  TResult = unknown,
>(id: string): TechniqueModule<TInput, TParams, TResult> | undefined {
  return techniqueRegistry.get<TInput, TParams, TResult>(id);
}

/**
 * Lista todas as técnicas disponíveis no registro padrão da aplicação.
 */
export function listTechniques(): readonly AnyTechniqueModule[] {
  return techniqueRegistry.list();
}
