// Edge Function: convidar-paciente. A lógica está em handler.ts.
import { servir } from "../_compartilhado/servir.ts";
import { criarHandler } from "./handler.ts";

servir(criarHandler);
