'use strict';

/*
 * Fixed Graph: keeps the nodes of Obsidian's global graph exactly where you left them.
 *
 * How it works. The graph renderer gives every new node a random position and sends it to a
 * web worker that runs the physics. This plugin wraps that worker connection as soon as the
 * graph view is created, before any node exists:
 *   - saved coordinates replace the random ones before the first frame is drawn;
 *   - the "run" flag is removed from the messages, so the physics never starts.
 *
 * These are internal Obsidian APIs. Everything that depends on them is in GraphController
 * and in the "Graph view hook" section of the plugin class.
 */

const obsidian = require('obsidian');

const GRAPH_VIEW = 'graph';
const LEGACY_PLUGIN = 'persistent-graph';
const DATA_VERSION = 1;
const SAVE_DELAY = 400;
const SETTLE_DELAY = 1200;
const DELETE_GRACE = 60 * 1000;
const DEFAULT_SPACING = 60;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
// Obsidian's default forces, in the units the physics worker expects.
const DEFAULT_FORCES = { centerStrength: 0.1, linkStrength: 1, linkDistance: 250, repelStrength: 1000 };

const STRINGS = {
	en: {
		cmdToggle: 'Toggle fixed positions',
		cmdRearrange: 'Rearrange nodes',
		cmdUndo: 'Restore previous layout',
		on: 'Node positions are fixed.',
		off: 'Node positions are no longer fixed. Saved positions are kept.',
		setFix: 'Fix node positions',
		setFixDesc: 'When off, the graph behaves as usual. Saved positions are kept.',
		setRearrangeDesc: 'Runs the physics once and saves the new layout. The current layout is kept as the previous one.',
		setUndoDesc: 'Undoes the last rearrangement. Run it again to switch back.',
		rearrangeButton: 'Rearrange',
		undoButton: 'Restore',
		confirmTitle: 'Rearrange nodes?',
		confirmText: 'All visible nodes will move. You can return to the current layout with the "Restore previous layout" command.',
		cancel: 'Cancel',
		arranging: 'Arranging nodes…',
		arranged: 'The new layout is saved.',
		restored: 'The previous layout is restored.',
		noBackup: 'There is no previous layout yet.',
		noGraph: 'Could not open the graph view.',
		incompatible: 'Fixed Graph does not support this version of Obsidian yet. The graph works as usual.',
	},
	ru: {
		cmdToggle: 'Включить или выключить фиксацию',
		cmdRearrange: 'Расставить заново',
		cmdUndo: 'Вернуть предыдущую раскладку',
		on: 'Положение узлов зафиксировано.',
		off: 'Фиксация выключена. Сохранённые позиции не изменятся.',
		setFix: 'Фиксировать положение узлов',
		setFixDesc: 'Если выключить, граф ведёт себя как обычно. Сохранённые позиции не изменятся.',
		setRearrangeDesc: 'Один раз запускает физику и запоминает новую раскладку. Текущая сохранится как предыдущая.',
		setUndoDesc: 'Отменяет последнюю расстановку. Повторный запуск вернёт её обратно.',
		rearrangeButton: 'Расставить',
		undoButton: 'Вернуть',
		confirmTitle: 'Расставить узлы заново?',
		confirmText: 'Все видимые узлы сдвинутся. Текущую раскладку можно вернуть командой «Вернуть предыдущую раскладку».',
		cancel: 'Отмена',
		arranging: 'Расставляю узлы…',
		arranged: 'Новая раскладка сохранена.',
		restored: 'Предыдущая раскладка возвращена.',
		noBackup: 'Предыдущей раскладки пока нет.',
		noGraph: 'Не удалось открыть граф.',
		incompatible: 'Fixed Graph пока не поддерживает эту версию Obsidian. Граф работает как обычно.',
	},
};

function language() {
	const code = obsidian.getLanguage ? obsidian.getLanguage() : window.localStorage.getItem('language');
	return code === 'ru' ? 'ru' : 'en';
}

const round = (n) => Math.round(n * 100) / 100;

function parsePositions(raw) {
	const result = new Map();
	if (!raw || typeof raw !== 'object') return result;
	for (const id of Object.keys(raw)) {
		const p = raw[id];
		if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) result.set(id, [p[0], p[1]]);
	}
	return result;
}

/** Finds free spots for nodes that have no saved position. Never moves the existing ones. */
class Placer {
	constructor(positions) {
		this.cells = new Map();
		this.spacing = DEFAULT_SPACING;
		const points = [...positions.values()];
		this.spacing = Placer.typicalSpacing(points);
		for (const p of points) this.occupy(p);

		const n = points.length;
		this.cx = n ? points.reduce((s, p) => s + p[0], 0) / n : 0;
		this.cy = n ? points.reduce((s, p) => s + p[1], 0) / n : 0;
		const radii = points.map((p) => Math.hypot(p[0] - this.cx, p[1] - this.cy)).sort((a, b) => a - b);
		// Ignore the few farthest nodes, otherwise one outlier would push the edge away.
		this.edge = (n ? radii[Math.floor((n - 1) * 0.95)] : 0) + this.spacing * 2;
		this.angle = 0;
	}

	/** Median distance to the nearest neighbour, measured on a sample. */
	static typicalSpacing(points) {
		if (points.length < 3) return DEFAULT_SPACING;
		const step = Math.max(1, Math.floor(points.length / 200));
		const nearest = [];
		for (let i = 0; i < points.length; i += step) {
			let best = Infinity;
			for (let j = 0; j < points.length; j++) {
				if (i === j) continue;
				best = Math.min(best, Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]));
			}
			nearest.push(best);
		}
		nearest.sort((a, b) => a - b);
		return Math.max(DEFAULT_SPACING / 2, nearest[nearest.length >> 1]);
	}

	key(x, y) {
		return Math.floor(x / this.spacing) + ':' + Math.floor(y / this.spacing);
	}

	occupy(p) {
		const key = this.key(p[0], p[1]);
		const cell = this.cells.get(key);
		if (cell) cell.push(p);
		else this.cells.set(key, [p]);
	}

	isFree(x, y) {
		const min = this.spacing * 0.8;
		for (let dx = -1; dx <= 1; dx++) {
			for (let dy = -1; dy <= 1; dy++) {
				const cell = this.cells.get(this.key(x + dx * this.spacing, y + dy * this.spacing));
				if (cell && cell.some((p) => Math.hypot(p[0] - x, p[1] - y) < min)) return false;
			}
		}
		return true;
	}

	/** Closest free spot to the centre of the given points. */
	near(anchors) {
		const ax = anchors.reduce((s, p) => s + p[0], 0) / anchors.length;
		const ay = anchors.reduce((s, p) => s + p[1], 0) / anchors.length;
		for (let i = 1; ; i++) {
			const r = this.spacing * Math.sqrt(i);
			const x = ax + r * Math.cos(i * GOLDEN_ANGLE);
			const y = ay + r * Math.sin(i * GOLDEN_ANGLE);
			if (this.isFree(x, y)) return this.take(x, y);
		}
	}

	/** Next free spot on the rim of the graph. */
	outside() {
		for (;;) {
			const x = this.cx + this.edge * Math.cos(this.angle);
			const y = this.cy + this.edge * Math.sin(this.angle);
			this.angle += this.spacing / this.edge;
			if (this.angle >= 2 * Math.PI) {
				this.angle = 0;
				this.edge += this.spacing;
			}
			if (this.isFree(x, y)) return this.take(x, y);
		}
	}

	take(x, y) {
		const p = [round(x), round(y)];
		this.occupy(p);
		return p;
	}
}

/**
 * Controls one open global graph.
 * Modes: "fixed" (no physics), "free" (stock behaviour), "settling" (physics runs once,
 * then the result is saved).
 */
class GraphController {
	static supports(view) {
		const r = view && view.renderer;
		return !!(
			r && r.worker &&
			typeof r.worker.postMessage === 'function' &&
			typeof r.worker.onmessage === 'function' &&
			Array.isArray(r.nodes) && r.nodeLookup &&
			typeof r.changed === 'function'
		);
	}

	constructor(plugin, view) {
		this.plugin = plugin;
		this.view = view;
		this.renderer = view.renderer;
		this.mode = 'free';
		this.settleTimer = null;
		this.lastResult = null;
		this.forcesReplaced = false;

		const worker = this.worker = this.renderer.worker;
		this.originalPost = worker.postMessage;
		this.originalOnMessage = worker.onmessage;
		this.wrappedPost = (message, ...rest) => {
			let outgoing = message;
			try {
				outgoing = this.onOutgoing(message);
			} catch (e) {
				console.error('Fixed Graph', e);
			}
			this.originalPost.call(worker, outgoing, ...rest);
		};
		this.wrappedOnMessage = (event) => {
			if (event.data.ignore) return this.originalOnMessage.call(worker, event);
			// A step computed before the physics was stopped must not move anything.
			if (this.mode === 'fixed') return;
			this.lastResult = event.data;
			if (this.mode === 'settling') this.armSettleTimer();
			this.originalOnMessage.call(worker, event);
		};
		worker.postMessage = this.wrappedPost;
		worker.onmessage = this.wrappedOnMessage;
	}

	send(message) {
		this.originalPost.call(this.worker, message);
	}

	onOutgoing(message) {
		if (!message || this.mode === 'free') return message;
		if (this.mode === 'settling') {
			if (message.nodes) this.armSettleTimer();
			return message;
		}

		if (message.forceNode) this.onDrag(message.forceNode);
		const outgoing = Object.assign({}, message, { alphaTarget: 0 });
		delete outgoing.run;
		delete outgoing.alpha;
		delete outgoing.forceNode;
		if (message.nodes) {
			const ids = Object.keys(message.nodes);
			this.plugin.ensurePositions(this.renderer, ids);
			outgoing.nodes = this.applyPositions(ids);
		}
		return outgoing;
	}

	/** Only a real drag moves a node: other plugins may send forceNode as well. */
	onDrag({ id, x, y }) {
		const node = this.renderer.dragNode;
		if (!node || node.id !== id) return;
		if (x === null || y === null) {
			this.plugin.nodeDropped(this, id, node.x, node.y);
		} else {
			node.x = x;
			node.y = y;
		}
	}

	applyPositions(ids) {
		const nodes = {};
		for (const id of ids) {
			const node = this.renderer.nodeLookup[id];
			const p = this.plugin.positions.get(id);
			if (!node || !p) {
				nodes[id] = false;
				continue;
			}
			if (node !== this.renderer.dragNode) {
				node.x = p[0];
				node.y = p[1];
			}
			nodes[id] = [node.x, node.y];
		}
		return nodes;
	}

	/** Puts every node at its saved position and stops the physics. */
	fix() {
		this.leaveSettling();
		this.mode = 'fixed';
		this.renderer.workerResults = null;
		const ids = this.renderer.nodes.map((n) => n.id);
		this.plugin.ensurePositions(this.renderer, ids);
		this.send({ nodes: this.applyPositions(ids), alphaTarget: 0 });
		this.renderer.changed();
	}

	free() {
		this.leaveSettling();
		const wasFixed = this.mode === 'fixed';
		this.mode = 'free';
		if (wasFixed) this.send({ nodes: this.currentPositions(), alpha: 0.3, run: true });
		this.renderer.changed();
	}

	/** Runs the physics once. With compact, first shrinks the layout to a natural size. */
	settle(compact) {
		this.leaveSettling();
		this.mode = 'settling';
		this.lastResult = null;

		const options = this.view.dataEngine && this.view.dataEngine.getOptions ? this.view.dataEngine.getOptions() : null;
		if (options && !options.centerStrength && !options.repelStrength && !options.linkStrength) {
			// With all forces at zero the physics would change nothing.
			this.forcesReplaced = { linkDistance: options.linkDistance };
			this.send({ forces: DEFAULT_FORCES });
		}
		if (compact) this.compact();
		if (this.renderer.nodes.length) {
			this.send({ nodes: this.currentPositions(), alpha: 1, alphaTarget: 0, run: true });
			this.armSettleTimer();
		}
		this.renderer.changed();
	}

	leaveSettling() {
		window.clearTimeout(this.settleTimer);
		this.settleTimer = null;
		if (this.forcesReplaced) {
			const { linkDistance } = this.forcesReplaced;
			this.send({ forces: { centerStrength: 0, linkStrength: 0, repelStrength: 0, linkDistance } });
			this.forcesReplaced = false;
		}
	}

	compact() {
		const nodes = this.renderer.nodes;
		const n = nodes.length;
		if (!n) return;
		const cx = nodes.reduce((s, node) => s + node.x, 0) / n;
		const cy = nodes.reduce((s, node) => s + node.y, 0) / n;
		const radius = Math.max(1, ...nodes.map((node) => Math.hypot(node.x - cx, node.y - cy)));
		const factor = Math.sqrt((n * 3600) / Math.PI) / radius;
		for (const node of nodes) {
			node.x = (node.x - cx) * factor;
			node.y = (node.y - cy) * factor;
		}
	}

	currentPositions() {
		const nodes = {};
		for (const node of this.renderer.nodes) nodes[node.id] = [node.x, node.y];
		return nodes;
	}

	armSettleTimer() {
		window.clearTimeout(this.settleTimer);
		this.settleTimer = window.setTimeout(() => this.onSettled(), SETTLE_DELAY);
	}

	/** The worker has been silent for a while, so the layout is final. */
	onSettled() {
		if (this.mode !== 'settling' || !this.lastResult) return;
		// Read the worker's own result: the renderer does not update in a hidden window.
		const { id, buffer } = this.lastResult;
		const layout = new Map();
		if (buffer.byteLength >= id.length * 8) {
			const values = new Float32Array(buffer, 0, id.length * 2);
			id.forEach((nodeId, i) => {
				if (this.renderer.nodeLookup[nodeId]) layout.set(nodeId, [round(values[i * 2]), round(values[i * 2 + 1])]);
			});
		}
		if (layout.size) this.plugin.layoutSettled(this, layout);
	}

	detach() {
		if (this.mode !== 'free' && !this.renderer.destroyed) this.free();
		window.clearTimeout(this.settleTimer);
		this.mode = 'free';
		// If another plugin wrapped the worker after us, stay in the chain as a pass-through.
		if (this.worker.postMessage === this.wrappedPost) this.worker.postMessage = this.originalPost;
		if (this.worker.onmessage === this.wrappedOnMessage) this.worker.onmessage = this.originalOnMessage;
	}
}

class ConfirmModal extends obsidian.Modal {
	constructor(app, t, onConfirm) {
		super(app);
		this.setTitle(t.confirmTitle);
		this.contentEl.createEl('p', { text: t.confirmText });
		new obsidian.Setting(this.contentEl)
			.addButton((b) => b.setButtonText(t.cancel).onClick(() => this.close()))
			.addButton((b) => b.setButtonText(t.rearrangeButton).setCta().onClick(() => {
				this.close();
				onConfirm();
			}));
	}
}

class FixedGraphSettingTab extends obsidian.PluginSettingTab {
	display() {
		const { containerEl, plugin } = this;
		const t = plugin.t;
		containerEl.empty();
		new obsidian.Setting(containerEl)
			.setName(t.setFix)
			.setDesc(t.setFixDesc)
			.addToggle((toggle) => toggle.setValue(plugin.enabled).onChange((value) => plugin.setEnabled(value)));
		new obsidian.Setting(containerEl)
			.setName(t.cmdRearrange)
			.setDesc(t.setRearrangeDesc)
			.addButton((b) => b.setButtonText(t.rearrangeButton).onClick(() => {
				plugin.confirmRearrange(() => this.app.setting && this.app.setting.close());
			}));
		new obsidian.Setting(containerEl)
			.setName(t.cmdUndo)
			.setDesc(t.setUndoDesc)
			.addButton((b) => b.setButtonText(t.undoButton).onClick(() => plugin.restorePrevious()));
	}

	constructor(app, plugin) {
		super(app, plugin);
		this.plugin = plugin;
	}
}

module.exports = class FixedGraphPlugin extends obsidian.Plugin {
	async onload() {
		this.t = STRINGS[language()];
		this.controllers = new Map();
		this.positions = new Map();
		this.previous = null;
		this.enabled = true;
		// Nodes put on the rim in this session because they had no links yet.
		this.unlinked = new Set();
		this.savePending = false;
		this.requestSave = obsidian.debounce(() => this.flush(), SAVE_DELAY);

		await this.loadState();
		this.hookGraphView();

		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => this.onRename(file.path, oldPath)));
		this.registerEvent(this.app.vault.on('delete', (file) => this.onDelete(file.path)));
		this.registerEvent(this.app.workspace.on('quit', (tasks) => {
			if (this.savePending) tasks.addPromise(this.flush());
		}));

		this.addCommand({ id: 'toggle', name: this.t.cmdToggle, callback: () => this.setEnabled(!this.enabled) });
		this.addCommand({ id: 'rearrange', name: this.t.cmdRearrange, callback: () => this.confirmRearrange() });
		this.addCommand({ id: 'restore-previous', name: this.t.cmdUndo, callback: () => this.restorePrevious() });
		this.addSettingTab(new FixedGraphSettingTab(this.app, this));
	}

	onunload() {
		for (const controller of [...this.controllers.values()]) controller.detach();
		this.controllers.clear();
		if (this.savePending) this.flush();
	}

	// ---- Storage ----

	async loadState() {
		const data = await this.loadData();
		if (data) this.readState(data);
		else await this.importLegacy();
	}

	readState(data) {
		this.enabled = data.enabled !== false;
		this.positions = parsePositions(data.positions);
		this.previous = data.previous ? parsePositions(data.previous) : null;
	}

	async importLegacy() {
		const path = `${this.app.vault.configDir}/plugins/${LEGACY_PLUGIN}/data.json`;
		try {
			if (!(await this.app.vault.adapter.exists(path))) return;
			const legacy = JSON.parse(await this.app.vault.adapter.read(path));
			for (const node of legacy.nodePositions || []) {
				if (typeof node.id === 'string' && Number.isFinite(node.x) && Number.isFinite(node.y)) {
					this.positions.set(node.id, [round(node.x), round(node.y)]);
				}
			}
		} catch (e) {
			console.error('Fixed Graph: could not import Persistent Graph data', e);
		}
		if (this.positions.size) this.touch();
	}

	/** Called by Obsidian when data.json was changed from outside, for example by a sync tool. */
	async onExternalSettingsChange() {
		const data = await this.loadData();
		if (!data) return;
		this.readState(data);
		this.syncAll();
	}

	touch() {
		this.savePending = true;
		this.requestSave();
	}

	async flush() {
		this.savePending = false;
		await this.saveData({
			version: DATA_VERSION,
			enabled: this.enabled,
			positions: Object.fromEntries(this.positions),
			previous: this.previous ? Object.fromEntries(this.previous) : null,
		});
	}

	// ---- Graph view hook ----

	hookGraphView() {
		const registry = this.app.viewRegistry;
		if (!registry || !registry.viewByType) {
			this.reportIncompatible();
			return;
		}
		const plugin = this;
		const wrap = () => {
			const original = registry.viewByType[GRAPH_VIEW];
			if (!original || original.fixedGraph === plugin) return;
			const creator = (leaf) => {
				const view = original(leaf);
				// The view exists but is not loaded yet, so it has no nodes.
				if (plugin._loaded) plugin.attach(view);
				return view;
			};
			creator.fixedGraph = plugin;
			registry.viewByType[GRAPH_VIEW] = creator;
			plugin.register(() => {
				if (registry.viewByType[GRAPH_VIEW] === creator) registry.viewByType[GRAPH_VIEW] = original;
			});
		};
		wrap();
		// The core Graph plugin registers its view again when it is turned off and on.
		this.registerEvent(registry.on('view-registered', (type) => {
			if (type === GRAPH_VIEW) wrap();
		}));
		for (const leaf of this.app.workspace.getLeavesOfType(GRAPH_VIEW)) {
			// A background tab holds a placeholder. The real graph will come through the wrapped creator.
			if (!leaf.isDeferred) this.attach(leaf.view);
		}
	}

	attach(view) {
		if (!view || this.controllers.has(view)) return;
		if (!GraphController.supports(view)) {
			this.reportIncompatible();
			return;
		}
		const controller = new GraphController(this, view);
		this.controllers.set(view, controller);
		view.register(() => {
			if (this.controllers.get(view) !== controller) return;
			this.controllers.delete(view);
			controller.detach();
		});
		this.sync(controller);
	}

	reportIncompatible() {
		if (this.incompatibleReported) return;
		this.incompatibleReported = true;
		new obsidian.Notice(this.t.incompatible, 10000);
	}

	sync(controller) {
		if (!this.enabled) controller.free();
		else if (this.positions.size) controller.fix();
		else controller.settle(false);
	}

	syncAll() {
		for (const controller of this.controllers.values()) this.sync(controller);
	}

	// ---- Positions ----

	/** Makes sure every listed node has a position. Nodes that already have one are not moved. */
	ensurePositions(renderer, ids) {
		const missing = new Set();
		for (const id of ids) {
			if (!renderer.nodeLookup[id]) continue;
			if (!this.positions.has(id)) {
				if (!this.inheritUnresolved(renderer, id)) missing.add(id);
			} else if (this.unlinked.has(id) && this.anchors(renderer, id).length) {
				// It waited on the rim until its first link appeared.
				this.unlinked.delete(id);
				this.positions.delete(id);
				missing.add(id);
			}
		}
		if (!missing.size) return;

		const placer = new Placer(this.positions);
		let queue = [...missing];
		while (queue.length) {
			const rest = [];
			for (const id of queue) {
				const anchors = this.anchors(renderer, id);
				if (anchors.length) this.positions.set(id, placer.near(anchors));
				else rest.push(id);
			}
			if (rest.length === queue.length) {
				// No linked node has a place yet: put one on the rim, the others may follow it.
				const linkedIndex = Math.max(0, rest.findIndex((id) => renderer.nodeLookup[id].getRelated().length));
				const [id] = rest.splice(linkedIndex, 1);
				this.positions.set(id, placer.outside());
				if (!renderer.nodeLookup[id].getRelated().length) this.unlinked.add(id);
			}
			queue = rest;
		}
		this.touch();
	}

	anchors(renderer, id) {
		const result = [];
		for (const other of renderer.nodeLookup[id].getRelated()) {
			if (other !== id && this.positions.has(other)) result.push(this.positions.get(other));
		}
		return result;
	}

	/** A note created from an unresolved link takes the place of that link's node. */
	inheritUnresolved(renderer, id) {
		if (!id.endsWith('.md')) return false;
		const path = id.slice(0, -3);
		for (const name of [path, path.slice(path.lastIndexOf('/') + 1)]) {
			if (this.positions.has(name) && !renderer.nodeLookup[name]) {
				this.positions.set(id, this.positions.get(name));
				this.positions.delete(name);
				this.touch();
				return true;
			}
		}
		return false;
	}

	nodeDropped(source, id, x, y) {
		const old = this.positions.get(id);
		const next = [round(x), round(y)];
		if (old && old[0] === next[0] && old[1] === next[1]) return;
		this.positions.set(id, next);
		this.unlinked.delete(id);
		this.touch();
		for (const controller of this.controllers.values()) {
			if (controller !== source && controller.mode === 'fixed') controller.fix();
		}
	}

	onRename(path, oldPath) {
		let changed = false;
		for (const map of [this.positions, this.previous]) {
			if (!map) continue;
			for (const [id, p] of [...map]) {
				if (id !== oldPath && !id.startsWith(oldPath + '/')) continue;
				map.delete(id);
				map.set(path + id.slice(oldPath.length), p);
				changed = true;
			}
		}
		if (this.unlinked.delete(oldPath)) this.unlinked.add(path);
		if (changed) this.touch();
	}

	/** Sync tools may delete a file and create it again, so the place is freed with a delay. */
	onDelete(path) {
		const timer = window.setTimeout(() => {
			if (this.app.vault.getAbstractFileByPath(path)) return;
			if (this.positions.delete(path)) this.touch();
		}, DELETE_GRACE);
		this.register(() => window.clearTimeout(timer));
	}

	// ---- Commands ----

	setEnabled(value) {
		if (this.enabled === value) return;
		this.enabled = value;
		this.touch();
		this.syncAll();
		new obsidian.Notice(value ? this.t.on : this.t.off);
	}

	confirmRearrange(beforeStart) {
		new ConfirmModal(this.app, this.t, () => {
			if (beforeStart) beforeStart();
			this.rearrange();
		}).open();
	}

	async rearrange() {
		const { workspace } = this.app;
		let leaf = workspace.getLeavesOfType(GRAPH_VIEW)[0];
		if (!leaf) {
			leaf = workspace.getLeaf('tab');
			await leaf.setViewState({ type: GRAPH_VIEW, active: true });
		}
		await workspace.revealLeaf(leaf);
		const controller = this.controllers.get(leaf.view);
		if (!controller) {
			new obsidian.Notice(this.t.noGraph);
			return;
		}
		new obsidian.Notice(this.t.arranging);
		controller.settle(true);
	}

	layoutSettled(controller, layout) {
		const isFirst = this.positions.size === 0;
		if (!isFirst) this.previous = new Map(this.positions);
		// Nodes hidden by a filter are not in the layout and keep their places.
		for (const [id, p] of layout) this.positions.set(id, p);
		this.unlinked.clear();
		this.touch();
		this.syncAll();
		if (!isFirst) new obsidian.Notice(this.t.arranged);
	}

	restorePrevious() {
		if (!this.previous) {
			new obsidian.Notice(this.t.noBackup);
			return;
		}
		[this.positions, this.previous] = [this.previous, this.positions];
		this.unlinked.clear();
		this.touch();
		this.syncAll();
		new obsidian.Notice(this.t.restored);
	}
};
