Voces de las escenas contadas con imágenes y texto, un archivo por frase: `<escena>-<número>.mp3`. El texto está en `shared/src/story/es.ts`, en el mismo orden.

## Usar una voz grabada

Reemplaza el archivo por la grabación, en `.mp3` y con el mismo nombre, y ejecuta `npm run make:voices:times`: el servidor espera lo que dura cada frase.

## Voces generadas

Se hicieron con [Piper](https://pypi.org/project/piper-tts/); el comando está en `tools/stage-videos/voices.py`. Si cambias una frase en `es.ts`, vuelve a generar la suya y ejecuta `npm run make:voices:times`.

| Personaje | Voz | Licencia indicada por su autor |
|---|---|---|
| Narrador, Gael, Comandante, voz desconocida | `es_MX-ald-medium` | Unlicense |
| Gilbertito, NÉBULA | `es_MX-claude-high` | Apache 2.0 |
