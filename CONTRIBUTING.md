# Вклад

```bash
npm install
npm run dev
```

Перед отправкой изменений:

```bash
npm run verify
```

Правила проекта:

- Не редактируйте `package.json` и `vite.config.ts` вручную — используйте
  `npm install` / `npm pkg set`.
- `malaya-voda.html` и `dist/` генерируются; не правите их напрямую.
  Пересобирайте через `npm run build:standalone`.
- Тексты интерфейса лежат в `src/i18n.ts`; новые строки добавляйте сразу
  на русском и английском.
