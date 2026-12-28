Voces de los videos de cada etapa, un archivo por frase: `<video>-<número>.wav`. El texto de cada frase está en `../scenes.ts`, en el mismo orden.

## Usar una voz grabada

Guarda aquí la grabación con el mismo nombre (sirve cualquier formato, por ejemplo `jungle-boss-1.m4a`; tiene prioridad sobre el `.wav`) y ejecuta `npm run make:videos:sound`. Si dice otra cosa o dura más, cambia el texto o los tiempos en `../scenes.ts` y ejecuta `npm run make:videos`, porque el subtítulo es parte de la imagen.

## Voces generadas

Se hicieron con [Piper](https://pypi.org/project/piper-tts/) y `../voices.py`, en esta computadora:

| Personaje | Voz | Licencia indicada por su autor |
|---|---|---|
| Gael, Comandante | `es_MX-ald-medium` | Unlicense |
| Gilbertito | `es_MX-claude-high` | Apache 2.0 |
