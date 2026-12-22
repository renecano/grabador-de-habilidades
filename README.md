# Grabador de habilidades

Haces una tarea en el navegador una vez mientras la explicas en voz alta. El grabador la convierte en una habilidad con formato `SKILL.md` que otro agente puede ejecutar con valores distintos.

**Demo:** https://grabador-de-habilidades.vercel.app

![La página con el portal de práctica, el panel de grabación y la habilidad generada](docs/captura.png)

## Qué incluye

| Pieza | Qué hace | Dónde vive |
| --- | --- | --- |
| Web | Demo con un portal de práctica, editor de la habilidad y descarga | `web/`, se despliega en Vercel |
| Extensión de Chrome | Graba en cualquier sitio, desde el panel lateral | `extension/`, se descarga desde la web |
| Compilador | Convierte acciones y narración en `SKILL.md` y `steps.json` | `src/core/` |
| Ejecutor | Repite la tarea con Playwright | `src/runner/run.mjs`, va dentro de cada habilidad |

La web sola no puede grabar otros sitios, porque el navegador aísla cada página. Por eso existe la extensión. La demo desplegada cubre el ciclo completo (grabar, editar, repetir y descargar) dentro del portal de práctica.

## Probarlo

```bash
npm install
npm run dev
```

Abre `http://localhost:5173`. La voz funciona en Chrome y Edge; en los demás navegadores se narra por escrito.

Para usar la extensión, ejecuta `npm run build:extension`, abre `chrome://extensions`, activa el modo de desarrollador y carga la carpeta `dist-extension`.

## Usar una habilidad

Cada descarga es una carpeta:

```
registrar-pedido-portal/
├── SKILL.md
└── scripts/
    ├── run.mjs
    ├── steps.json
    └── package.json
```

Cópiala a `~/.claude/skills/` para Claude Code o a `~/.openclaw/workspace/skills/` para OpenClaw. También se puede ejecutar sin agente:

```bash
cd scripts && npm install && npx playwright install chromium && cd ..
node scripts/run.mjs --set cliente='Café Tres Ríos' --set cantidad=9
```

El script responde en JSON. Sale con 0 si terminó, 1 si faltan datos, 2 si un paso falló y 3 si necesita permiso. Cuando un paso falla entrega la captura y el punto exacto, y `SKILL.md` le pide al agente seguir desde ahí con sus propias herramientas de navegador.

## Cómo decide

- **Qué paso explica cada frase.** Cada frase va al paso que estaba empezando o al siguiente. La primera, si suena a objetivo («voy a…»), describe la tarea completa.
- **Qué valores cambian.** Lo escrito y lo elegido se vuelve parámetro, salvo que digas que es fijo («siempre pongo lo mismo»). Se corrige con una casilla.
- **Qué elemento tocar.** Usa el atributo de prueba, el rol con su nombre accesible, la etiqueta y, al final, la posición. Si un botón se repite en una tabla, recuerda el texto de su fila. Si el elemento depende de un parámetro, nunca recurre a la posición, para no tocar la fila de otra persona.
- **Cuándo pedir permiso.** Los clics que pagan, envían, borran, confirman o publican detienen el script hasta recibir `--yes`.

## Privacidad

- Las contraseñas, códigos y datos de tarjeta se detectan por el tipo y el nombre del campo. Su valor no se guarda; al ejecutar se pasa en una variable `SKILL_<NOMBRE>`. La detección es por reglas, así que revisa los parámetros antes de compartir una habilidad.
- La narración sí se conserva, incluido cualquier secreto que digas en voz alta.
- La transcripción usa la API de voz del navegador. En Chrome, el audio pasa por el servicio de Google.
- La extensión pide acceso a los sitios al grabar y solo registra la pestaña elegida y las que se abran desde ella.
- La web no tiene servidor ni base de datos.

## Pulir con Claude (opcional)

La web puede pedir a Claude (`claude-opus-5-6`) que reescriba los textos y decida mejor qué cambia. Usa la clave de API de quien la escribe, que va directo del navegador a Anthropic y no se guarda. Claude solo puede cambiar textos y marcas: no toca elementos ni valores, y no puede quitar un permiso. Si el modelo rechaza la solicitud, la API la reintenta con otro modelo de Claude (`fallbacks`).

## Pruebas

```bash
npm test           # compilador, grabador, narración y límites del pulido
npm run test:e2e   # navegador real; antes: npx playwright install chromium
```

Las de extremo a extremo graban en el portal y en un sitio con sesión usando la extensión, descargan la habilidad, la descomprimen y la ejecutan con otros valores. También comprueban que la contraseña no aparezca en ningún lado y que un cambio en la página produzca un error claro. Con `CHROMIUM_PATH` se usa un Chromium ya instalado.

No están automatizados el micrófono real, el aviso de permisos de Chrome ni la llamada a la API de Anthropic.

## Despliegue

Está en Vercel y cada push a `main` se publica solo. Para desplegar una copia, impórtala en [vercel.com/new](https://vercel.com/new): `vercel.json` ya trae el comando, la carpeta de salida y las cabeceras de seguridad. No hay variables de entorno.

## Límites conocidos

- No graba dentro de iframes, ni arrastrar y soltar, ni atajos de teclado aparte de Enter y Escape.
- Los archivos que se suben quedan como parámetro con la ruta.
- Los sitios con CAPTCHA o verificación en dos pasos necesitan a una persona, o una sesión abierta con `--profile` o `--cdp`.
- La extensión no está publicada en Chrome Web Store.
