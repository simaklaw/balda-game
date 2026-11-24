import type { AuthProof } from '../platform/types';

export type AuthAttempt = (proof: AuthProof) => Promise<{ ok: true } | { ok: false; message: string }>;

export interface AuthOutcome {
  ok: boolean;
  /** Под каким провайдером вошли (guest при откате). */
  provider: AuthProof['provider'];
  /** Сообщение для игрока, если пришлось играть гостем или вход не удался. */
  notice?: string;
}

/**
 * Вход с доказательством площадки; если сервер отказал (выключен провайдер,
 * подпись не прошла, истёк срок) — не блокируем игру, а входим гостем и честно
 * говорим об этом. Гость не получает рейтинг подтверждённого аккаунта.
 */
export async function authWithFallback(proof: AuthProof | null, attempt: AuthAttempt): Promise<AuthOutcome> {
  if (proof !== null && proof.provider !== 'guest') {
    const first = await attempt(proof);
    if (first.ok) return { ok: true, provider: proof.provider };
    const guest = await attempt({ provider: 'guest' });
    if (guest.ok) return { ok: true, provider: 'guest', notice: 'Вход через площадку не подтверждён — играете как гость' };
    return { ok: false, provider: 'guest', notice: guest.message };
  }
  const res = await attempt({ provider: 'guest' });
  return res.ok ? { ok: true, provider: 'guest' } : { ok: false, provider: 'guest', notice: res.message };
}
