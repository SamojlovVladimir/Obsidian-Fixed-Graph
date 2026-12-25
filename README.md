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

### Mouse and keyboard

| Action | Result |
|---|---|
| Shift + drag a node | Moves it with everything that hangs on it. The main part of the graph stays |
| Alt + click a node | Adds it to the selection or removes it |
| Alt + drag from empty space | Selects nodes with a box |
| Drag a selected node | Moves the whole selection |
| Click empty space or Esc | Clears the selection |
| Ctrl + Z | Undoes the last move or circle |
| Ctrl + Y or Ctrl + Shift + Z | Redoes it |

On macOS, use Option instead of Alt and Cmd instead of Ctrl.

### Commands

| Command | What it does |
|---|---|
| Toggle fixed positions | Switches between the fixed graph and the usual behaviour |
| Rearrange nodes | Runs the physics once and saves the new layout |
| Restore previous layout | Undoes the last rearrangement |
| Arrange in a circle | Puts the selected notes in an even circle around the most linked one. Also in the right-click menu of a node |
| Undo node move, Redo node move | Same as Ctrl + Z and Ctrl + Y |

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

### Мышь и клавиатура

| Действие | Результат |
|---|---|
| Shift + перетаскивание узла | Двигает его вместе со всем, что на нём висит. Основная часть графа стоит на месте |
| Alt + щелчок по узлу | Добавляет его к выделению или убирает |
| Alt + перетаскивание по пустому месту | Выделяет узлы рамкой |
| Перетаскивание выделенного узла | Двигает всё выделенное |
| Щелчок по пустому месту или Esc | Снимает выделение |
| Ctrl + Z | Отменяет последнее перемещение или круг |
| Ctrl + Y или Ctrl + Shift + Z | Повторяет его |

На macOS вместо Alt используйте Option, вместо Ctrl — Cmd.

### Команды

| Команда | Что делает |
|---|---|
| Включить или выключить фиксацию | Переключает между неподвижным графом и обычным поведением |
| Расставить заново | Один раз запускает физику и запоминает новую раскладку |
| Вернуть предыдущую раскладку | Отменяет последнюю расстановку |
| Расставить по кругу | Ставит выделенные заметки ровным кругом вокруг самой связанной из них. Есть и в меню узла по правой кнопке |
| Отменить или повторить перемещение узлов | То же, что Ctrl + Z и Ctrl + Y |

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
