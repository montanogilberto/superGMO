import type { WorldId } from '@sgmo/shared';
import type { Lang } from './strings';

export interface WorldText {
  name: string; tagline: string;
  boss: string; bossGoal: string;
  /** What to do in a zone with an objective. */
  objective: string;
  levels: readonly [string, string, string, string, string];
  /** How to survive its hazards. */
  tip: string;
}

const es: Record<WorldId, WorldText> = {
  jungle: { name: 'Selva', tagline: 'Invasión tropical', boss: 'Coloso de Hierro', bossGoal: 'Derrota al Coloso de Hierro', objective: 'Destruye el generador y su guardia', levels: ['Desembarco verde', 'Ruinas perdidas', 'Pantano enemigo', 'Fuego en la maleza', 'El Coloso'], tip: 'El lodo te frena. Salta por encima.' },
  beach: { name: 'Playa', tagline: 'Asalto a la costa', boss: 'Cangrejo Acorazado', bossGoal: 'Derrota al Cangrejo Acorazado', objective: 'Destruye el radar', levels: ['Cabeza de playa', 'La estación de radar', 'Campo minado', 'Bajo los morteros', 'Pinzas de acero'], tip: 'Las minas parpadean antes de estallar.' },
  city: { name: 'Ciudad', tagline: 'Guerra urbana', boss: 'Behemot', bossGoal: 'Derrota al Behemot', objective: 'Destruye el inhibidor de señal', levels: ['Avenida tomada', 'Sin señal', 'Barrio en llamas', 'Lluvia de misiles', 'El Behemot'], tip: 'Las rejillas sueltan vapor cada pocos segundos.' },
  desert: { name: 'Desierto', tagline: 'Arena y emboscadas', boss: 'Gusano de Arena', bossGoal: 'Derrota al Gusano de Arena', objective: 'Destruye el pozo petrolero', levels: ['Mar de dunas', 'Oro negro', 'Ojo de la tormenta', 'Templo sepultado', 'Lo que hay debajo'], tip: 'La tormenta te empuja aunque saltes.' },
  snow: { name: 'Nieve', tagline: 'Combate ártico', boss: 'Yeti Glacial', bossGoal: 'Derrota al Yeti Glacial', objective: 'Destruye la antena', levels: ['Bajo cero', 'Estación polar', 'Lluvia de hielo', 'La gran ventisca', 'Guarida del Yeti'], tip: 'La nieve profunda te deja casi inmóvil.' },
  volcano: { name: 'Volcán', tagline: 'Supervivencia en la lava', boss: 'Titán de Magma', bossGoal: 'Derrota al Titán de Magma', objective: 'Destruye el taladro', levels: ['Tierra quemada', 'La perforación', 'Campo de géiseres', 'Cielo de fuego', 'Corazón del volcán'], tip: 'La lava quema. Sáltala o rodéala.' },
  factory: { name: 'Fábrica', tagline: 'Robots industriales', boss: 'Maestro de la Forja', bossGoal: 'Derrota al Maestro de la Forja', objective: 'Destruye la ensambladora', levels: ['Turno de noche', 'Línea de montaje', 'Derrame químico', 'Producción total', 'La Forja'], tip: 'Las prensas caen con ritmo. Cruza justo después del golpe.' },
  ocean: { name: 'Océano', tagline: 'Combate submarino', boss: 'Kraken', bossGoal: 'Derrota al Kraken', objective: 'Destruye el reactor', levels: ['Descenso', 'El reactor hundido', 'Fumarolas', 'Cargas de profundidad', 'El abismo'], tip: 'Bajo el agua saltas más alto y caes más lento.' },
  alien: { name: 'Planeta Alien', tagline: 'Criaturas y tecnología de otro mundo', boss: 'Reina de la Colmena', bossGoal: 'Derrota a la Reina de la Colmena', objective: 'Destruye la colmena', levels: ['Primer contacto', 'Bosque de esporas', 'La colmena', 'Tormenta de plasma', 'La Reina'], tip: 'Las esporas suben después de un destello.' },
  space: { name: 'Espacio', tagline: 'La última fortaleza', boss: 'Señor Supremo', bossGoal: 'Derrota al Señor Supremo', objective: 'Destruye el núcleo de escudos', levels: ['Muelle orbital', 'Red de láseres', 'Pozo de gravedad', 'Lluvia de meteoros', 'El Señor Supremo'], tip: 'Los pozos de gravedad te arrastran hacia el borde.' },
};
const en: Record<WorldId, WorldText> = {
  jungle: { name: 'Jungle', tagline: 'Tropical invasion', boss: 'Iron Colossus', bossGoal: 'Defeat the Iron Colossus', objective: 'Destroy the generator and its guards', levels: ['Green landing', 'Lost ruins', 'Enemy swamp', 'Brushfire', 'The Colossus'], tip: 'Mud slows you down. Jump over it.' },
  beach: { name: 'Beach', tagline: 'Coastal assault', boss: 'Dread Crab', bossGoal: 'Defeat the Dread Crab', objective: 'Destroy the radar', levels: ['Beachhead', 'Radar station', 'Minefield', 'Under the mortars', 'Steel claws'], tip: 'Mines blink before they go off.' },
  city: { name: 'City', tagline: 'Urban warfare', boss: 'Behemoth', bossGoal: 'Defeat the Behemoth', objective: 'Destroy the signal jammer', levels: ['Occupied avenue', 'No signal', 'Burning quarter', 'Missile rain', 'The Behemoth'], tip: 'Grates release steam every few seconds.' },
  desert: { name: 'Desert', tagline: 'Sand and ambushes', boss: 'Sandworm', bossGoal: 'Defeat the Sandworm', objective: 'Destroy the oil pump', levels: ['Sea of dunes', 'Black gold', 'Eye of the storm', 'Buried temple', 'What lies below'], tip: 'Sandstorms push you even in the air.' },
  snow: { name: 'Snow', tagline: 'Arctic combat', boss: 'Glacial Yeti', bossGoal: 'Defeat the Glacial Yeti', objective: 'Destroy the antenna', levels: ['Below zero', 'Polar station', 'Ice rain', 'The great blizzard', "The Yeti's lair"], tip: 'Deep snow nearly stops you.' },
  volcano: { name: 'Volcano', tagline: 'Lava survival', boss: 'Magma Titan', bossGoal: 'Defeat the Magma Titan', objective: 'Destroy the drill', levels: ['Scorched earth', 'The drilling', 'Geyser field', 'Sky of fire', 'Heart of the volcano'], tip: 'Lava burns. Jump over it or go around.' },
  factory: { name: 'Factory', tagline: 'Industrial robots', boss: 'Forgemaster', bossGoal: 'Defeat the Forgemaster', objective: 'Destroy the assembler', levels: ['Night shift', 'Assembly line', 'Chemical spill', 'Full production', 'The Forge'], tip: 'Presses fall in rhythm. Cross right after the hit.' },
  ocean: { name: 'Ocean', tagline: 'Underwater combat', boss: 'Kraken', bossGoal: 'Defeat the Kraken', objective: 'Destroy the reactor', levels: ['Descent', 'The sunken reactor', 'Smokers', 'Depth charges', 'The abyss'], tip: 'Under water you jump higher and fall more slowly.' },
  alien: { name: 'Alien Planet', tagline: 'Creatures and technology from another world', boss: 'Hive Queen', bossGoal: 'Defeat the Hive Queen', objective: 'Destroy the hive', levels: ['First contact', 'Spore forest', 'The hive', 'Plasma storm', 'The Queen'], tip: 'Spores rise after a flash.' },
  space: { name: 'Space', tagline: 'The final fortress', boss: 'Overlord', bossGoal: 'Defeat the Overlord', objective: 'Destroy the shield core', levels: ['Orbital dock', 'Laser grid', 'Gravity well', 'Meteor shower', 'The Overlord'], tip: 'Gravity wells drag you towards the edge.' },
};
export const WORLD_TEXT: Record<Lang, Record<WorldId, WorldText>> = { es, en };
