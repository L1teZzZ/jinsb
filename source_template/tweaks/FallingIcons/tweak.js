// FallingIcons v2.1 — полная версия: userInteractionEnabled=NO, pan + fallback touches, автосброс 15 сек

let bodies = [];
let isFallen = false;
let loopRunning = false;
let runId = 0;
let lastTapTime = 0;
let lastMoveTime = 0;
let draggedBody = null;
let panLastX = 0;
let panLastY = 0;
let animStartTs = 0;

const FPS_DT      = 0.033;
const GRAVITY     = 2.4;
const BOUNCE      = 0.45;
const FRICTION    = 0.94;
const FLOOR_Y     = 665;
const MAX_ANIM_MS = 15000;

function readPoint(pt) {
    if (!pt) return null;
    if (Array.isArray(pt) && pt.length >= 2) {
        const x = Number(pt[0]);
        const y = Number(pt[1]);
        return (Number.isFinite(x) && Number.isFinite(y)) ? { x, y } : null;
    }
    if (typeof pt === "object") {
        const x = Number(pt.x);
        const y = Number(pt.y);
        return (Number.isFinite(x) && Number.isFinite(y)) ? { x, y } : null;
    }
    return null;
}

function wakeLoop() {
    if (!loopRunning && isFallen && pref("enabled")) {
        loopRunning = true;
        runId++;
        stepPhysics(runId);
    }
}

function startPhysics() {
    let list = null;
    try { list = views("SBIconView"); } catch (e) { return; }
    if (!list || list.length === 0) return;

    runId++;
    loopRunning = false;
    draggedBody = null;

    for (const ob of bodies) {
        if (ob && ob.icon) {
            try { ob.icon.setUserInteractionEnabled_(true); } catch (e) {}
        }
    }
    bodies = [];

    for (const icon of list) {
        if (!icon) continue;

        let startX = 196, startY = 300;
        try {
            const c = readPoint(icon.center());
            if (!c) continue;
            startX = c.x; startY = c.y;
        } catch (e) { continue; }

        // Текущая страница + не док (с поддержкой верхних виджетов от startY >= 60)
        if (startX < 0 || startX > 393 || startY < 60 || startY > 700) continue;

        const maxDrop = Math.max(20, FLOOR_Y - startY);
        bodies.push({
            icon: icon,
            origX: startX, origY: startY,
            maxDrop: maxDrop,
            x: 0, y: 0,
            vx: (Math.random() - 0.5) * 4,
            vy: 0,
            angle: 0,
            va: (Math.random() - 0.5) * 0.04,
            delay: Math.floor(Math.random() * 8)
        });

        // Пропускаем касания сквозь иконку на скроллвью, чтобы работало перетаскивание
        try { icon.setUserInteractionEnabled_(false); } catch (e) {}
    }

    isFallen = true;
    animStartTs = Date.now();
    wakeLoop();
}

function stepPhysics(currentRunId) {
    if (currentRunId !== runId || !loopRunning || !pref("enabled")) return;

    // Автоматический безопасный возврат через 15 сек (защита от EXC_BAD_ACCESS)
    if (Date.now() - animStartTs > MAX_ANIM_MS) {
        resetIcons();
        return;
    }

    let anyMoving = false;

    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (!b || !b.icon) continue;

        if (b.delay > 0) { b.delay--; anyMoving = true; continue; }

        if (draggedBody !== b) {
            b.vy += GRAVITY;
            b.vx *= FRICTION;
            b.x += b.vx;
            b.y += b.vy;
            b.angle += b.va;

            if (b.y >= b.maxDrop) {
                b.y = b.maxDrop;
                b.vy = -b.vy * BOUNCE;
                b.vx *= 0.85;
                b.va *= 0.65;
                if (Math.abs(b.vy) < 2.0)  b.vy = 0;
                if (Math.abs(b.vx) < 0.4)  b.vx = 0;
                if (Math.abs(b.va) < 0.015) b.va = 0;
            }

            const minX = 35  - b.origX;
            const maxX = 358 - b.origX;
            const minY = 75  - b.origY;
            if (b.y < minY) { b.y = minY; b.vy = -b.vy * BOUNCE; }
            if (b.x < minX) { b.x = minX; b.vx = -b.vx * BOUNCE; }
            if (b.x > maxX) { b.x = maxX; b.vx = -b.vx * BOUNCE; }

            if (b.vy !== 0 || b.vx !== 0 || b.y < b.maxDrop) anyMoving = true;
        } else {
            anyMoving = true;
        }

        if (!Number.isFinite(b.x))     b.x = 0;
        if (!Number.isFinite(b.y))     b.y = 0;
        if (!Number.isFinite(b.angle)) b.angle = 0;

        const cos = Math.cos(b.angle);
        const sin = Math.sin(b.angle);
        try {
            b.icon.setTransform_([cos, sin, -sin, cos, b.x, b.y]);
        } catch (e) {
            continue;
        }
    }

    if (anyMoving) {
        after(FPS_DT, () => stepPhysics(currentRunId));
    } else {
        loopRunning = false;
    }
}

function resetIcons() {
    runId++;
    loopRunning = false;
    isFallen = false;
    draggedBody = null;
    for (const b of bodies) {
        if (!b || !b.icon) continue;
        try { b.icon.setTransform_([1, 0, 0, 1, 0, 0]); } catch (e) {}
        try { b.icon.setUserInteractionEnabled_(true); } catch (e) {}
    }
    bodies = [];
}

function toggleGravity() {
    if (!pref("enabled")) { resetIcons(); return; }
    if (!isFallen) startPhysics(); else resetIcons();
}

function findBodyAt(px, py) {
    let best = null, bestDist = 85;
    for (const b of bodies) {
        if (!b) continue;
        const curX = b.origX + b.x;
        const curY = b.origY + b.y;
        const dx = px - curX, dy = py - curY;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < bestDist) { bestDist = d; best = b; }
    }
    return best;
}

// Блокируем скролл страниц во время перетаскивания иконки
try {
    hook("SBIconScrollView", "setContentOffset:", (self, orig, offset) => {
        if (isFallen && draggedBody && pref("enabled")) return;
        orig(offset);
    });
} catch (e) {}

// Основной обработчик перетаскивания (через UIPanGestureRecognizer)
function onScrollPan(self, orig, pan) {
    if (isFallen && pref("enabled") && pan) {
        try {
            const state = Number(pan.state());
            const pt = readPoint(pan.locationInView_(self));

            if (state === 1 && pt) {
                const hit = findBodyAt(pt.x, pt.y);
                if (hit) {
                    draggedBody = hit;
                    hit.delay = 0; hit.vx = 0; hit.vy = 0; hit.va = 0;
                    panLastX = pt.x; panLastY = pt.y;
                    animStartTs = Date.now(); // продлеваем таймер, пока играешь с иконками
                    wakeLoop();
                    return;
                }
            } else if (state === 2 && draggedBody && pt) {
                const now = Date.now();
                if (now - lastMoveTime >= 25) {
                    lastMoveTime = now;
                    const dx = pt.x - panLastX;
                    const dy = pt.y - panLastY;
                    if (Number.isFinite(dx) && Number.isFinite(dy)) {
                        draggedBody.x += dx;
                        draggedBody.y += dy;
                        draggedBody.vx = dx * 0.9;
                        draggedBody.vy = dy * 0.9;
                        draggedBody.va = dx * 0.004;
                        panLastX = pt.x; panLastY = pt.y;
                        animStartTs = Date.now();
                        wakeLoop();
                    }
                }
                return;
            } else if ((state === 3 || state === 4 || state === 5) && draggedBody) {
                draggedBody = null;
                wakeLoop();
                return;
            }
        } catch (e) { draggedBody = null; }
    }
    orig(pan);
}

try { hook("SBIconScrollView", "handlePan:",  onScrollPan); } catch (e) {}
try { hook("SBIconScrollView", "_handlePan:", onScrollPan); } catch (e) {}

// Резервный захват и перетаскивание через touchesBegan / touchesMoved
try {
    hook("SBIconScrollView", "touchesBegan:withEvent:", (self, orig, touches, event) => {
        orig(touches, event);
        if (!isFallen || !pref("enabled") || draggedBody) return;
        try {
            const touch = touches.anyObject();
            const pt = touch ? readPoint(touch.locationInView_(self)) : null;
            if (!pt) return;
            const hit = findBodyAt(pt.x, pt.y);
            if (hit) {
                draggedBody = hit;
                hit.delay = 0; hit.vx = 0; hit.vy = 0; hit.va = 0;
                panLastX = pt.x; panLastY = pt.y;
                animStartTs = Date.now();
                wakeLoop();
            }
        } catch (e) {}
    });
} catch (e) {}

function onTouchesMoved(self, orig, touches, event) {
    orig(touches, event);
    if (!isFallen || !pref("enabled") || !draggedBody) return;
    try {
        const touch = touches.anyObject();
        if (!touch) return;
        const pt = readPoint(touch.locationInView_(self));
        if (!pt) return;
        const now = Date.now();
        if (now - lastMoveTime < 25) return;
        lastMoveTime = now;
        const dx = pt.x - panLastX;
        const dy = pt.y - panLastY;
        if (Number.isFinite(dx) && Number.isFinite(dy)) {
            draggedBody.x += dx;
            draggedBody.y += dy;
            draggedBody.vx = dx * 0.9;
            draggedBody.vy = dy * 0.9;
            draggedBody.va = dx * 0.004;
            panLastX = pt.x; panLastY = pt.y;
            animStartTs = Date.now();
            wakeLoop();
        }
    } catch (e) { draggedBody = null; }
}
try { hook("SBIconScrollView", "touchesMoved:withEvent:", onTouchesMoved); } catch (e) {}

// Отпускание пальца + двойной тап по пустому месту экрана
function onBgTap(self, orig, touches, event) {
    orig(touches, event);
    if (draggedBody) {
        draggedBody = null;
        wakeLoop();
        return;
    }
    const now = Date.now();
    const diff = now - lastTapTime;
    if (diff > 60 && diff < 350) {
        lastTapTime = 0;
        toggleGravity();
    } else if (diff >= 350) {
        lastTapTime = now;
    }
}
try { hook("SBIconScrollView", "touchesEnded:withEvent:",     onBgTap); } catch (e) {}
try { hook("SBIconScrollView", "touchesCancelled:withEvent:", onBgTap); } catch (e) {}
