# Fixed Graph

[English](#english) · [Русский](#русский)

## English

An Obsidian plugin that keeps the nodes of the global graph exactly where you left them.

Obsidian runs a physics simulation every time the graph is opened, so nodes drift. Fixed Graph puts saved coordinates in place before the first frame is drawn and does not start the physics at all.

### Features

- The graph opens with every node already in place.
- Drag a node and its new position is saved when you release it. Nothing else moves.
- New notes appear next to the notes they are linked to. Notes without links go to the rim and move next to a linked note once, if a link appears in the same session.
- Renamed and moved notes keep their place. So do nodes hidden by a filter.
- On first launch, positions are imported from the Persistent Graph plugin if its data is found.

### Commands

| Command | What it does |
|---|---|
| Toggle fixed positions | Switches between the fixed graph and the usual behaviour |
| Rearrange nodes | Runs the physics once and saves the new layout |
| Restore previous layout | Undoes the last rearrangement |

### Installation

1. Download `main.js` and `manifest.json` from this repository.
2. Put them in `<your vault>/.obsidian/plugins/fixed-graph/`.
3. Restart Obsidian and enable **Fixed Graph** in Settings → Community plugins.

### Good to know

- Only the global graph is fixed. The local graph is not affected.
- While positions are fixed, the force sliders do not move nodes.
- Positions are stored in the plugin's `data.json`. It contains the names of your notes, so do not publish it.
- The plugin uses internal Obsidian APIs, and an Obsidian update may break it. If it cannot connect to the graph, it shows a notice and leaves the graph as usual.
- Tested on Obsidian 1.16.2 for Windows. Not tested on mobile.

## Русский

Плагин для Obsidian, который держит узлы общего графа ровно там, где вы их оставили.

При каждом открытии графа Obsidian запускает физику, и узлы расползаются. Fixed Graph подставляет сохранённые координаты до первого кадра и физику не запускает.

### Возможности

- Граф открывается сразу с узлами на местах.
- Перетащенный узел сохраняется, когда вы его отпускаете. Остальные не двигаются.
- Новые заметки появляются рядом со связанными. Заметки без ссылок встают с краю и один раз переезжают к связанной заметке, если ссылка появилась в том же сеансе.
- Переименованные и перемещённые заметки остаются на месте, как и узлы, скрытые фильтром.
- При первом запуске позиции переносятся из плагина Persistent Graph, если его данные найдены.

### Команды

| Команда | Что делает |
|---|---|
| Включить или выключить фиксацию | Переключает между неподвижным графом и обычным поведением |
| Расставить заново | Один раз запускает физику и запоминает новую раскладку |
| Вернуть предыдущую раскладку | Отменяет последнюю расстановку |

### Установка

1. Скачайте `main.js` и `manifest.json` из этого репозитория.
2. Положите их в `<ваше хранилище>/.obsidian/plugins/fixed-graph/`.
3. Перезапустите Obsidian и включите **Fixed Graph** в разделе «Настройки → Сторонние плагины».

### Полезно знать

- Фиксируется только общий граф. Локальный работает как обычно.
- Пока фиксация включена, ползунки сил узлы не двигают.
- Позиции хранятся в файле плагина `data.json`. В нём есть названия ваших заметок, поэтому не публикуйте его.
- Плагин использует внутренний API Obsidian, и обновление может его сломать. Если подключиться к графу не удалось, плагин покажет уведомление и оставит граф как есть.
- Проверено на Obsidian 1.16.2 для Windows. На телефоне не проверялось.
