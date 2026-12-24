import { MISSIONS, type Mission } from '../game/missions';
import { duelMission } from '../game/skirmish';
import type { Ref } from './save';

/** The mission a battle refers to. Skirmish maps are rebuilt from their seed. */
export const missionOf = (r: Ref): Mission => (r.kind === 'mission' ? MISSIONS[r.index] : duelMission(r.duel));
