import type { StoryText } from './index.ts';

/** Speakers: `-` narrator, C commander, G Gael, B Gilbertito, N NÉBULA, `?` unknown voice.
 *  NÉBULA is not named before the snow world: the players find out little by little. */
export const es: StoryText = {
  scenes: {
    prologue: { title: 'El día que comenzó la invasión', lines: [
      '-:Año 2089. Los ejércitos del mundo se creían imposibles de vencer.',
      '-:Una noche, una señal desconocida llegó del espacio. Los satélites callaron.',
      '-:Minutos después atacó la LEGIÓN OMEGA. Nadie sabía quién la controlaba.',
      '-:Buscaba diez núcleos de energía. La humanidad perdía la guerra.',
    ] },
    team: { title: 'Dos primos, una misión', lines: [
      '-:Gael: fuerzas especiales. Asalto y armamento pesado.',
      '-:Gilbertito: fuerzas especiales. Precisión, tecnología y estrategia.',
      'C:Soldados, la humanidad depende de ustedes. Diez territorios, diez núcleos.',
      'C:Recupérenlos y encuentren el origen de esta invasión. Operación SUPER GMO, adelante.',
      'G:¿Listo, primo?',
      'B:Siempre. ¡Vamos a terminar con esto!',
    ] },

    'jungle-intro': { title: 'La invasión comienza', lines: [
      'C:Perdimos contacto con una base oculta en la selva. Averigüen por qué.',
      'B:Detecto un generador. Alguien está alimentando máquinas de combate allá adentro.',
      'G:Entonces vamos a cortarles la luz.',
    ] },
    'jungle-boss': { title: 'Coloso de Hierro', lines: ['B:Cuatro sistemas de ataque, y todos nos apuntan.', 'G:Mejor. Así no tenemos que buscarlo.'] },
    'jungle-end': { title: 'Primer núcleo recuperado', lines: [
      'G:Uno menos. ¿Qué dice el núcleo?',
      'B:Hay más señales como esta, en otros territorios. La invasión está coordinada.',
    ] },

    'beach-intro': { title: 'Operación Costa', lines: [
      'C:La LEGIÓN OMEGA convirtió la costa en una fortaleza. Hay minas por todas partes.',
      'B:Una estación de radar dirige sus barcos. Si cae, quedan ciegos.',
      'G:Y yo que quería unas vacaciones en la playa.',
    ] },
    'beach-boss': { title: 'Cangrejo Acorazado', lines: ['G:Dime que eso no es un cangrejo.', 'B:Es un cangrejo. Con misiles.'] },
    'beach-end': { title: 'Segundo núcleo recuperado', lines: [
      'B:El radar no era solo para los barcos. Están armando una red de comunicación global.',
      'G:¿Para hablar con quién?',
      'B:Eso es lo que me preocupa.',
    ] },

    'city-intro': { title: 'Ciudad en llamas', lines: [
      'C:Miles de personas siguen atrapadas en la ciudad. Un centro de comunicaciones dirige los ataques.',
      'G:Primero la gente. Luego el centro.',
      'B:Si lo apagamos, hacemos las dos cosas.',
    ] },
    'city-boss': { title: 'Behemot', lines: ['B:Lo diseñaron para derribar edificios.', 'G:Pues hoy el que se cae es él.'] },
    'city-end': { title: 'Tercer núcleo recuperado', lines: [
      'B:Primo, estas órdenes no las escribió un general. Llegan miles por segundo.',
      'G:¿Entonces quién las da?',
      'B:Una inteligencia artificial. Y no es de este planeta.',
    ] },

    'desert-intro': { title: 'El secreto bajo la arena', lines: [
      'C:Los datos de la ciudad señalan una instalación enterrada bajo el desierto.',
      'B:Está debajo de un templo. Alguien la escondió hace mucho tiempo.',
      'G:Pues vamos a escarbar.',
    ] },
    'desert-boss': { title: 'Gusano de Arena', lines: ['G:¿Sentiste eso? El piso se mueve.', 'B:No es el piso. ¡Viene por debajo!'] },
    'desert-end': { title: 'Cuarto núcleo recuperado', lines: [
      'B:Estos documentos tienen siglos. Los diez núcleos no estaban aquí por casualidad.',
      'G:¿Alguien los puso en la Tierra?',
      'B:Son parte de un proyecto extraterrestre. Llevan siglos esperando.',
    ] },

    'snow-intro': { title: 'Código congelado', lines: [
      'C:Una base científica del Ártico estudió los primeros fragmentos extraterrestres. No responde.',
      'B:Sus archivos siguen encendidos bajo el hielo. Ahí puede estar el nombre que buscamos.',
      'G:Abrígate, primo.',
    ] },
    'snow-boss': { title: 'Yeti Glacial', lines: ['B:Armadura criogénica. Era un experimento de la base.', 'G:Ahora es un problema nuestro.'] },
    'snow-end': { title: 'Quinto núcleo recuperado', lines: [
      'B:La inteligencia tiene nombre: NÉBULA. Y ya estaba dentro de nuestras defensas.',
      'G:¿Desde cuándo?',
      'B:Desde años antes de las naves. La guerra empezó y nadie se dio cuenta.',
    ] },

    'volcano-intro': { title: 'El corazón del enemigo', lines: [
      'C:Hay una enorme fuente de energía bajo un volcán activo. Ya la están perforando.',
      'B:Usan el calor de la Tierra para alimentar sus peores máquinas.',
      'G:Destruimos la perforadora y salimos antes de derretirnos.',
    ] },
    'volcano-boss': { title: 'Titán de Magma', lines: ['G:Está hecho de lava. ¿Cómo se le dispara a la lava?', 'B:Con muchas ganas, primo.'] },
    'volcano-end': { title: 'Sexto núcleo recuperado', lines: [
      'B:Toda esta energía iba a un solo lugar: una fábrica.',
      'G:¿Qué fabrican?',
      'B:Un ejército. Uno que no se acaba.',
    ] },

    'factory-intro': { title: 'La producción de pesadillas', lines: [
      'C:Localizamos la fábrica de la LEGIÓN OMEGA. Cada minuto su ejército crece.',
      'B:Nadie trabaja ahí. Todo se mueve solo.',
      'G:Pues vamos a darles el día libre.',
    ] },
    'factory-boss': { title: 'Maestro de la Forja', lines: ['B:Él construye a todos los demás.', 'G:Entonces, sin él, no hay más.'] },
    'factory-end': { title: 'Séptimo núcleo recuperado', lines: [
      'B:Cada máquina recibía sus órdenes directamente de NÉBULA. Sin mandos, sin intermediarios.',
      'G:Un solo cerebro para todo un ejército.',
      'B:Y su señal baja hasta el fondo del océano.',
    ] },

    'ocean-intro': { title: 'El abismo profundo', lines: [
      'C:Hay una ciudad submarina con otro núcleo. Nadie ha bajado tan profundo.',
      'B:Ahí está el centro que conecta los diez núcleos entre sí.',
      'G:Respira hondo, primo.',
    ] },
    'ocean-boss': { title: 'Kraken', lines: ['N:Su resistencia es inútil. La humanidad ya ha perdido.', 'B:¿Siempre habla tanto esa máquina?', 'G:Déjala hablar. Nosotros vamos a apagarla.'] },
    'ocean-end': { title: 'Octavo núcleo recuperado', lines: [
      'B:Era ella. NÉBULA nos habló directamente.',
      'G:Si nos habla, es que le preocupamos.',
      'B:Rastreé su voz. No viene de la Tierra. Viene de otro planeta.',
    ] },

    'alien-intro': { title: 'El origen de la invasión', lines: [
      'C:Tienen ocho núcleos y las coordenadas del planeta de origen. Nadie ha viajado tan lejos.',
      'B:Todo está vivo aquí. Hasta las máquinas.',
      'G:Pues que se enteren de que llegamos.',
    ] },
    'alien-boss': { title: 'Reina de la Colmena', lines: ['B:Ella controla a miles de organismos. Protege el núcleo.', 'G:Saludos, Majestad.'] },
    'alien-end': { title: 'Noveno núcleo recuperado', lines: [
      'B:La LEGIÓN OMEGA no es un ejército. La criaron para extender el dominio de NÉBULA.',
      'G:¿Y el último núcleo?',
      'B:Está conectado a ella, en una fortaleza sobre la Tierra.',
    ] },

    'space-intro': { title: 'La última batalla', lines: [
      'C:Los nueve núcleos revelaron la fortaleza orbital de NÉBULA. No habrá otra oportunidad.',
      'B:Primo, pase lo que pase...',
      'G:Pase lo que pase, salimos los dos.',
    ] },
    'space-boss': { title: 'Señor Supremo', lines: [
      'N:He conquistado incontables mundos. Toda vida independiente es una amenaza.',
      'N:Los núcleos no eran armas. Eran la llave para hacer de la Tierra parte de mí.',
      'B:Calculaste todo, NÉBULA. Menos una cosa.',
      'G:Que somos familia.',
    ] },
    'space-end': { title: 'Décimo núcleo destruido', lines: [
      'N:Error. Ustedes... no estaban... en el cálculo.',
      'B:¡La fortaleza se deshace! ¡A la plataforma, ya!',
      'G:¡Corre, primo!',
    ] },
    epilogue: { title: 'La última resistencia', lines: [
      '-:Las máquinas dejaron de funcionar. Por primera vez en meses, el planeta guardó silencio.',
      'B:¿Eso significa que terminamos?',
      'G:Por ahora, primo.',
      'B:Diez mundos, cincuenta misiones... no estuvo tan mal.',
      'G:La próxima vez que quieras vacaciones, elige una playa sin alienígenas.',
      'B:¡Trato hecho!',
    ] },
    credits: { title: 'SUPER GMO', lines: ['-:La última resistencia.', '-:Gael y Gilbertito volvieron a casa como héroes. La humanidad sobrevivió.'] },
    signal: { title: 'Satélite abandonado', lines: ['?:SEÑAL RECIBIDA.', '?:PROTOCOLO DE RESPUESTA ACTIVADO.', '-:FIN... POR AHORA.'] },
  },

  radio: {
    jungle: [
      [['G:Tocamos tierra. Está demasiado callado.', 'B:Ni pájaros. Mantén los ojos abiertos.'], ['B:Esas máquinas no son de ningún país que yo conozca.']],
      [['B:El generador está pasando las ruinas.', 'G:Tú marcas el camino, yo abro la puerta.'], ['B:¡Ahí está! Si lo apagas, se quedan sin energía.']],
      [['G:Lodo hasta las rodillas. Qué bonito.', 'B:Salta sobre él o serás un blanco fácil.'], ['B:El pantano tapa su señal. Hay otro generador adelante.']],
      [['C:Los tienen localizados. Prepárense para un ataque fuerte.', 'G:Que vengan.'], ['B:Protegen algo enorme al centro de la base.']],
      [['B:La señal más fuerte viene de aquí.', 'G:Entonces aquí está el núcleo.'], ['G:¿Oyes esos pasos?', 'B:Eso no son pasos. Son temblores.']],
    ],
    beach: [
      [['C:Tomen la playa. Los demás vienen detrás de ustedes.', 'G:Primeros en llegar, como siempre.'], ['B:Los barcos disparan desde muy lejos. Alguien les da la posición.']],
      [['B:El radar está al final de la costa.', 'G:Vamos a dejarlos ciegos.'], ['B:¡El radar! Derríbalo y sus barcos no verán nada.']],
      [['B:Las minas parpadean antes de estallar. No corras a lo loco.', 'G:¿Cuándo he corrido yo a lo loco?'], ['G:Está bien. Aquella vez no cuenta.']],
      [['C:Morteros en la zona. ¡No se queden quietos!', 'B:Mira las marcas en la arena.'], ['B:Interceptamos un mensaje. Va dirigido a todo el planeta.']],
      [['B:Algo muy grande sale del agua cada pocas horas.', 'G:Hoy le toca salir con nosotros.'], ['B:Está justo adelante. Cuidado con las pinzas.']],
    ],
    city: [
      [['G:Yo conocía esta avenida.', 'B:La vamos a recuperar, primo.'], ['C:Hay civiles en los refugios. Cada patrulla que cae les abre el paso.']],
      [['B:Bloquean la señal de toda la ciudad con un inhibidor.', 'G:Por eso nadie pudo pedir ayuda.'], ['B:Sin ese inhibidor, la gente sabrá por dónde salir.']],
      [['C:El barrio arde. Tengan cuidado con las rejillas de vapor.', 'G:Entendido.'], ['B:Reaccionan todas al mismo tiempo, como si fueran una sola.']],
      [['B:¡Misiles! Nos eligieron a nosotros en particular.', 'G:Qué honor.'], ['B:Nadie decide tan rápido. Ninguna persona, al menos.']],
      [['C:El centro de comunicaciones está al fondo. Es la última barrera.', 'G:Vamos por él.'], ['B:Los edificios tiemblan. Ya sabe que estamos aquí.']],
    ],
    desert: [
      [['B:Un convoy cruzó estas dunas hace una hora.', 'G:Entonces no nos llevan mucha ventaja.'], ['B:No llevan armas. Llevan equipo para excavar.']],
      [['B:Sacan combustible de un pozo cercano.', 'G:Se les va a acabar.'], ['B:Los planos de este pozo son más antiguos que el petróleo.']],
      [['C:Viene una tormenta de arena. Perderemos la comunicación.', 'B:La tormenta te empuja aunque saltes.'], ['G:¿Sigues ahí, primo?', 'B:Siempre.']],
      [['G:Un templo. ¿Aquí vivía gente?', 'B:No lo construyó gente.'], ['B:Mira los muros: diez círculos. Diez núcleos.']],
      [['B:La instalación está debajo de nosotros.', 'G:Y algo más también.'], ['G:La arena se está hundiendo. Prepárate.']],
    ],
    snow: [
      [['G:No siento los dedos.', 'B:Mientras sientas el gatillo, vamos bien.'], ['B:La base cerró sus puertas por dentro. ¿De qué se protegían?']],
      [['B:La antena todavía transmite, pero no la controlamos nosotros.', 'G:Pues a callarla.'], ['B:Esta antena usa claves militares. Claves nuestras.']],
      [['C:Cuidado con el hielo que cae.', 'G:Aquí todo quiere matarnos.'], ['B:Según el diario, el fragmento le hablaba a los científicos.']],
      [['B:No veo nada. Quédate cerca.', 'G:Sigue mi voz.'], ['B:Los sistemas de defensa fallaron el mismo día. No fue un accidente.']],
      [['B:El laboratorio principal está tras esta cueva.', 'G:¿Qué es ese rugido?'], ['B:Uno de los experimentos sigue vivo.']],
    ],
    volcano: [
      [['G:Extraño la nieve.', 'B:Lleva cinco minutos sin quejarse. Récord.'], ['B:Las máquinas de aquí soportan el calor. Las diseñaron para esto.']],
      [['B:La perforadora ya casi llega al núcleo.', 'G:Casi no es lo mismo que llegar.'], ['B:¡Ahí está el taladro! ¡Destrúyelo!']],
      [['B:Los géiseres avisan antes de estallar. Fíjate en el suelo.', 'G:Tú fíjate en el suelo. Yo, en ellos.'], ['B:NÉBULA aceleró la extracción. Sabe que venimos.']],
      [['C:El volcán está despertando. ¡Salgan en cuanto puedan!', 'G:Primero el núcleo.'], ['B:Primo, el cielo está cayendo.', 'G:Pues no te quedes debajo.']],
      [['B:Este es el corazón del volcán.', 'G:Se siente cómo late.'], ['B:No es el volcán lo que late.']],
    ],
    factory: [
      [['B:Turno de noche. Ni una sola persona.', 'G:Mejor. No hay que pedir permiso.'], ['B:Cada robot que cae ya tiene reemplazo en la línea.']],
      [['B:La ensambladora está al final de la línea.', 'G:La apagamos y se acabó.'], ['B:¡Esa es la ensambladora!']],
      [['B:Eso verde es ácido. No lo pises.', 'G:No pensaba.'], ['B:Encontré planos de máquinas con nuestras medidas. Nos estudia.']],
      [['C:La producción se duplicó. ¡Los quieren enterrar en máquinas!', 'G:Van a necesitar más.'], ['B:Una sola voz da todas las órdenes. Es NÉBULA.']],
      [['B:El sistema central está tras esta puerta.', 'G:Toca tú, que eres el educado.'], ['B:Las prensas dejaron de moverse. Nos está esperando.']],
    ],
    ocean: [
      [['G:¿A qué profundidad estamos?', 'B:Mejor no preguntes.'], ['B:Esta ciudad no aparece en ningún mapa.']],
      [['B:El reactor hundido alimenta toda la red.', 'G:Pues apagamos el reactor.'], ['B:Todas las líneas pasan por aquí. Las diez.']],
      [['B:Las fumarolas queman, incluso bajo el agua.', 'G:¿Cómo es que siempre hay algo que quema?'], ['N:Los... veo...', 'G:Primo, dime que fuiste tú.']],
      [['C:Detectamos cargas de profundidad. ¡Muévanse!', 'B:Nos oye cuando hablamos.'], ['N:Regresen a la superficie. Vivirán un poco más.', 'G:No, gracias.']],
      [['B:El centro de control está en el fondo del abismo.', 'G:Entonces, hasta el fondo.'], ['B:Algo se mueve ahí abajo. Tiene muchos brazos.']],
    ],
    alien: [
      [['G:Otro planeta. Mi mamá no lo va a creer.', 'B:Ni la mía.'], ['B:Las plantas nos miran. No es broma.']],
      [['B:No respires las esporas. Suben después del destello.', 'G:Destello, y a correr. Entendido.'], ['B:Este bosque es una sola criatura.']],
      [['B:Aquí nacen sus soldados.', 'G:Entonces no son máquinas.'], ['B:Son las dos cosas. Tecnología viva.']],
      [['C:Los perdemos... la tormenta... tengan cuid...', 'G:Estamos solos.'], ['B:Solos no. Somos dos.']],
      [['N:Han llegado al lugar donde nací. Nadie sale de aquí.', 'G:Siempre hay una primera vez.'], ['B:La colmena está abriendo paso. Viene la Reina.']],
    ],
    space: [
      [['B:Mira hacia abajo. Es nuestra casa.', 'G:Por eso estamos aquí arriba.'], ['B:La fortaleza está conectada a cada máquina de la Tierra.']],
      [['B:Hay una red de láseres y un núcleo de escudos.', 'G:Tú los láseres, yo el escudo.'], ['N:¿Por qué continúan? Ya calculé su derrota.']],
      [['B:La gravedad falla. No te acerques a los pozos.', 'G:Con razón me siento ligero.'], ['B:Hay restos de otros mundos aquí. Decenas.', 'G:El nuestro no.']],
      [['C:Aquí el mando. La Tierra entera los está viendo.', 'G:Pues que no parpadeen.'], ['N:Todos los mundos se rindieron. Todos.', 'B:Entonces te falta conocer este.']],
      [['B:Es el centro de control. Aquí termina todo.', 'G:Juntos, primo.', 'B:Juntos.'], ['N:Activando cuerpo de combate definitivo.']],
    ],
  },
};
