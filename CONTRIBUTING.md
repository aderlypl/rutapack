# Acuerdos de trabajo

Proyecto desarrollado de forma individual. Aun así se trabaja con ramas, Pull Requests
y autorrevisión, para dejar evidencia del proceso ágil (Sprint, backlog, PRs) que se
evalúa en las sustentaciones.

## Ramas

| Rama | Uso |
|---|---|
| `main` | Versión estable. Solo recibe merges desde `develop` para cada sustentación (sem. 7 y 15). |
| `develop` | Integración del sprint. Todo PR de funcionalidad apunta aquí. |
| `feature/HU-XX-descripcion` | Una rama por historia de usuario, creada desde `develop`. |
| `fix/descripcion` | Corrección de errores. |

No se hace push directo a `main` ni a `develop`: todo entra por Pull Request.

## Flujo de trabajo

1. Tomar una historia del tablero (GitHub Projects) y moverla a **En progreso**.
2. `git checkout develop && git pull` → `git checkout -b feature/HU-05-entregar-envio`
3. Trabajar con TDD: prueba en rojo → código mínimo en verde → refactorizar.
   Hacer commit en cada paso para que el historial muestre el ciclo.
4. Commits pequeños con [Conventional Commits](https://www.conventionalcommits.org/es/):
   - `test: clave de recojo incorrecta es rechazada` (rojo)
   - `feat: validar clave de recojo` (verde)
   - `refactor: extraer validación de identidad` (refactor)
   - `fix:`, `docs:`, `chore:`, `ci:`
5. Abrir PR hacia `develop` llenando la plantilla.
6. **Autorrevisión**: leer el diff completo en GitHub al día siguiente o tras un descanso,
   marcar la checklist y dejar al menos un comentario si algo se corrigió en la revisión.
7. Merge con *squash* y borrar la rama.

## Definition of Ready (DoR) — una historia puede empezar si

- [ ] Está escrita como "Como <rol>, quiero <acción>, para <beneficio>".
- [ ] Tiene criterios de aceptación verificables.
- [ ] Está estimada (puntos de historia).
- [ ] No depende de otra historia sin terminar.

## Definition of Done (DoD) — una historia está terminada si

- [ ] Cumple todos los criterios de aceptación.
- [ ] Tiene pruebas unitarias de las reglas de negocio nuevas (escritas antes del código).
- [ ] `npm test` pasa completo.
- [ ] `npm run typecheck` sin errores.
- [ ] Respeta la arquitectura: el dominio no importa nada de `application/` ni `infrastructure/`.
- [ ] Sin código comentado, `console.log` de depuración ni `any`.
- [ ] El pipeline de CI (GitHub Actions) está en verde en el PR.
- [ ] Autorrevisada en el PR con la checklist completa.
- [ ] README actualizado si cambia cómo se usa o se ejecuta el proyecto.
- [ ] Integrada en `develop`.

## Autorrevisión de código (qué mirar en cada PR)

- ¿Los nombres explican la intención sin necesidad de comentarios?
- ¿Las funciones hacen una sola cosa (SOLID - SRP)?
- ¿Las pruebas cubren el caso feliz **y** los casos de error?
- ¿Hay reglas de negocio fuera del dominio (en controladores o repositorios)?
- ¿Se exponen datos personales (DNI, celular, clave) donde no corresponde?
- Si se usó un asistente de IA: ¿entiendo y puedo defender cada línea en la sustentación?
