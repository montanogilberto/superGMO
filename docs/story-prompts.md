# Prompts de la historia

> **Aún no se usa.** Estas escenas son para la campaña de 10 mundos, que todavía no está en el juego: guardar aquí una imagen no la muestra.
> Los videos que sí se ven antes de cada etapa se graban con `npm run make:videos` (`tools/stage-videos/scenes.ts`).

Una imagen (o clip corto) por escena: 28 en total. El juego ya funciona sin ellas; cada una aparece sola al guardarla.

**Cómo usarlas**

1. Genera la imagen con el prompt de abajo, pegando al final el *estilo común*.
2. Guárdala en `client/src/assets/story/` con el nombre indicado: `prologue-1.jpg`, `beach-boss.png`…
3. Vuelve a compilar (`npm run build`). En desarrollo se ve al recargar.

Formatos: `.jpg`, `.png`, `.webp`, o `.mp4` / `.webm` sin sonido y en bucle. Horizontal 16:9, 1920×1080, menos de 400 KB por imagen y 3 MB por clip.
No pongas dos archivos con el mismo nombre y distinta extensión.

## Cuándo aparece cada escena

| Momento | Escena | Archivo |
|---|---|---|
| Al empezar **Selva 1**, antes de moverse | Prólogo (4 líneas) | `prologue-1`, `prologue-2`, `prologue-3` |
| Justo después | Presentación de los primos | `team` |
| Al empezar el **nivel 1 de cada mundo** | Llegada al mundo | `jungle-intro` … `space-intro` |
| Durante **los 50 niveles**: al llegar y antes de la tercera zona | Radio de los primos (no detiene el juego) | sin imagen: usa sus retratos |
| **Nivel 5**, al entrar a la arena | Presentación del jefe | `jungle-boss` … `space-boss` |
| Al vencer al jefe | Núcleo recuperado | `core` (la misma en los 10 mundos) |
| Al vencer al **Señor Supremo** | Epílogo | `epilogue` |
| Después | Créditos y señal | `credits`, `signal` |

Sin imagen, la llegada muestra una vista del mundo, y las escenas de jefe y de victoria se cuentan sobre la batalla.

## Estilo común (pégalo al final de cada prompt)

> Stylized 3D video game cinematic, painterly low-poly look, dramatic volumetric lighting, strong silhouettes, rich colors, wide 16:9 composition, main subject in the middle, empty darker space along the top and the bottom for text. No text, no logos, no watermark, no blood, no gore.

## Los protagonistas

Adjunta como referencia los retratos del juego para que siempre se vean iguales: `client/src/assets/gael-soldier.png` y `client/src/assets/gilbertito-boy.png`. Usa esos retratos, no fotos de personas reales.

Donde un prompt dice **[GAEL]** o **[GILBERTITO]**, pega esto:

- **[GAEL]**: `Gael, stylized game hero, short dark hair, black rectangular glasses, bright blue tactical vest over an olive green uniform, small radio on the shoulder, confident look`
- **[GILBERTITO]**: `Gilbertito, stylized game hero, black flat cap, bright red tactical vest over a camouflage uniform, clever smile`

## Inicio

**`prologue-1`**: Año 2089
> Futuristic Earth city at night in the year 2089, tall glowing towers, automated defense domes and patrol aircraft in perfect order, calm before the storm, seen from above.

**`prologue-2`**: La señal
> Huge radar dish and control room at night, every screen flickering with static, a strange violet signal descending from the stars, satellites going dark in the sky above.

**`prologue-3`**: El ataque
> Colossal dark alien warships breaking through burning clouds over several cities at once, red searchlights, rows of robotic soldiers marching out of the smoke, ten faint golden lights glowing across the planet.

**`team`**: Dos primos, una misión
> Two cousins standing side by side as equals in a military hangar, [GAEL] on the left and [GILBERTITO] on the right, bumping fists, a transport aircraft with its ramp open behind them, dawn light. Both the same size and importance in the frame.

## Llegada a cada mundo

En todas, los dos primos se ven de espaldas y pequeños frente al paisaje.

**`jungle-intro`**: Selva
> [GAEL] and [GILBERTITO] seen from behind at the edge of a vast rainforest at dawn, mist between giant trees, ancient ruins, a hidden military base with a generator pulsing with green light in the distance.

**`beach-intro`**: Playa
> [GAEL] and [GILBERTITO] seen from behind on a dune, a tropical beach turned into a fortress, blinking naval mines on the sand, a radar station on the cliff, dark robotic warships on the horizon, stormy golden light.

**`city-intro`**: Ciudad
> [GAEL] and [GILBERTITO] seen from behind on a broken avenue at night, skyscrapers on fire, robotic patrols with red eyes, a communications tower sending a violet beam into the clouds, orange embers in the air.

**`desert-intro`**: Desierto
> [GAEL] and [GILBERTITO] seen from behind on a high dune, endless desert, a wall of sandstorm approaching, a half-buried ancient temple with ten carved circles on its gate, an enemy convoy far away, hot low sun.

**`snow-intro`**: Nieve
> [GAEL] and [GILBERTITO] seen from behind in a blizzard, abandoned arctic research station covered in ice, one antenna still blinking, an alien fragment glowing violet beneath the transparent ice, northern lights.

**`volcano-intro`**: Volcán
> [GAEL] and [GILBERTITO] seen from behind on a black rock ledge, an active volcano, rivers of lava, a gigantic drilling machine sinking into the crater, ash falling, red and orange glow.

**`factory-intro`**: Fábrica
> [GAEL] and [GILBERTITO] seen from behind on a metal walkway, an endless automated factory with no workers, thousands of identical robots on assembly lines, giant presses, green acid tanks, cold light with orange sparks.

**`ocean-intro`**: Océano
> [GAEL] and [GILBERTITO] in diving helmets seen from behind, descending towards a sunken futuristic city in the deep ocean, ten glowing cables meeting at a central tower, bubbles, shafts of blue light fading into darkness.

**`alien-intro`**: Planeta Alien
> [GAEL] and [GILBERTITO] in light space suits seen from behind, standing on an alien planet, living plants with glowing eyes, giant spores, organic towers that breathe, two moons in a violet and teal sky.

**`space-intro`**: Espacio
> [GAEL] and [GILBERTITO] in space suits seen from behind at the hatch of a small ship, a colossal black orbital fortress with a single violet eye of light, planet Earth glowing blue below, floating asteroids.

## Jefes

En todas: el jefe llena el cuadro, visto desde abajo.

**`jungle-boss`**: Coloso de Hierro
> A giant iron war robot with four different weapon systems on its arms and shoulders, rusted green armor covered in vines, glowing orange core in the chest, stepping out of the jungle, trees bending around it.

**`beach-boss`**: Cangrejo Acorazado
> A gigantic amphibious mechanical crab rising from the surf, armored steel claws wide open, missile launchers on its shell, sea water pouring off, seaweed and barnacles on the metal.

**`city-boss`**: Behemot
> A colossal urban war machine as tall as the buildings, bulldozer jaws, heavy tracks crushing the street, red searchlights cutting through smoke, burning avenue behind it.

**`desert-boss`**: Gusano de Arena
> A gigantic mechanical sandworm bursting out of the desert, circular mouth of rotating metal blades, segmented bronze plates, a cascade of sand, sunset behind it.

**`snow-boss`**: Yeti Glacial
> A massive yeti with white fur and cryogenic armor, blue frozen pipes and glowing canisters on its back, icy breath, a broken laboratory inside an ice cave.

**`volcano-boss`**: Titán de Magma
> A mechanical titan with cracked black armor and molten lava flowing in its joints, a blazing furnace heart, rising from the crater, sparks and ash all around.

**`factory-boss`**: Maestro de la Forja
> A towering industrial machine lord built from hydraulic presses, many robotic arms with hammers and welding torches, a furnace for a face, conveyor belts around it like a throne.

**`ocean-boss`**: Kraken
> A colossal mechanical kraken in the dark abyss, armored tentacles crackling with blue electricity, one huge violet eye, the ruins of a sunken city beneath it.

**`alien-boss`**: Reina de la Colmena
> A majestic alien insect queen, half organic and half machine, crown of glowing horns, translucent wings, thousands of small creatures swirling around her, a golden core shining behind her in a living hive.

**`space-boss`**: Señor Supremo
> The final combat body of an ancient artificial intelligence, a towering black and gold machine with ten glowing cores in a ring behind it like a halo, a single violet eye, a shattered command room open to space, Earth in the background.

## Final

**`core`**: Núcleo recuperado (sirve para los 10 mundos)
> A glowing golden energy core the size of a ball floating between two raised hands, one with a blue sleeve band and the other with a red one, smoke of a finished battle and pieces of a defeated machine out of focus behind.

**`epilogue`**: La última resistencia
> [GAEL] and [GILBERTITO] sitting side by side on the edge of an evacuation platform, tired and smiling, watching the sunrise over a peaceful Earth, the last pieces of the orbital fortress falling like shooting stars.

**`credits`**: De vuelta a casa
> [GAEL] and [GILBERTITO] walking home along a street full of people celebrating, colorful paper flags, warm sunset, seen from behind, arms over each other's shoulders.

**`signal`**: Escena después de los créditos
> An abandoned broken satellite drifting in the dark on the far side of the Moon, completely silent, one tiny green light turning on, cold and mysterious, almost black image.

## Si prefieres video

Usa la imagen ya generada como primer cuadro y agrega:

> Slow cinematic push-in, 6 seconds, subtle movement of smoke, light and particles, characters almost still, seamless loop, no cuts, no camera shake, no text.
