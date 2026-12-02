import type { EstadoEnvio } from './EstadoEnvio';

/** Un registro del historial de rastreo. Inmutable: solo se agregan, nunca se editan. */
export interface EventoRastreo {
  readonly estado: EstadoEnvio;
  readonly agencia: string;
  readonly fechaHora: Date;
  readonly responsable: string;
  readonly observacion?: string;
}
