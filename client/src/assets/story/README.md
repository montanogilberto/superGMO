Imágenes o clips de las cinemáticas. El nombre de cada archivo es el de su escena: ver docs/story-prompts.md.

`opening.mp4` es la cinemática inicial (con sonido), que se ve antes del menú; `opening-poster.jpg` es su pantalla de inicio. Se hace en Blender con `art/cinematic.py` y `art/cinematic_edit.py`. Es una copia a 720p para web:

```bash
ffmpeg -i ORIGINAL.mp4 -vf scale=1280:-2 -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -g 60 -c:a aac -b:a 128k -movflags +faststart opening.mp4
```

Los demás `.mp4` son los videos de cada etapa: se graban con `npm run make:videos`, y sus diálogos están en `tools/stage-videos/scenes.ts`.
