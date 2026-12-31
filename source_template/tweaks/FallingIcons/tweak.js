// FallingIcons — проверенный код: без дока, с защитой от двойного срабатывания и свайпа страниц

let bodies = [];
let isFallen = false;
let loopRunning = false;
let runId = 0;
let lastTapTime = 0;
let lastMoveTime = 0;
let draggedBody = null;
let dragLastX = 0;
let dragLastY = 0;

const FPS_DT = 0.033;      // безопасные 30 FPS + авто-сон после остановки
const GRAVITY = 2.4;
const BOUNCE = 0.45;
const FRICTION = 0.94;
const FLOOR_Y = 665;       // пол ровно над доком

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
    bodies = [];

    for (const icon of list) {
        if (!icon) continue;

        let startX = 196;
        let startY = 300;
        try {
            const c = readPoint(icon.center());
            if (!c) continue;
            startX = c.x;
            startY = c.y;
        } catch (e) {
            continue;
        }

        // Берём только иконки/виджеты текущего экрана (исключаем док и соседние страницы)
        if (startX < 0 || startX > 393 || startY < 100 || startY > 700) continue;

        const maxDrop = Math.max(20, FLOOR_Y - startY);

        bodies.push({
            icon: icon,
            origX: startX,
            origY: startY,
            maxDrop: maxDrop,
            x: 0,
            y: 0,
            vx: (Math.random() - 0.5) * 4,
            vy: 0,
            angle: 0,
            va: (Math.random() - 0.5) * 0.04,
            delay: Math.floor(Math.random() * 8)
        });
    }

    isFallen = true;
    wakeLoop();
}

function stepPhysics(currentRunId) {
    if (currentRunId !== runId || !loopRunning || !pref("enabled")) return;

    let anyMoving = false;

    for (const b of bodies) {
        if (!b || !b.icon) continue;

        if (b.delay > 0) {
            b.delay--;
            anyMoving = true;
            continue;
        }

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

                if (Math.abs(b.vy) < 2.0) b.vy = 0;
                if (Math.abs(b.vx) < 0.4) b.vx = 0;
                if (Math.abs(b.va) < 0.015) b.va = 0;
            }

            const minX = 35 - b.origX;
            const maxX = 358 - b.origX;
            const minY = 75 - b.origY;

            if (b.y < minY) { b.y = minY; b.vy = -b.vy * BOUNCE; }
            if (b.x < minX) { b.x = minX; b.vx = -b.vx * BOUNCE; }
            if (b.x > maxX) { b.x = maxX; b.vx = -b.vx * BOUNCE; }

            if (b.vy !== 0 || b.vx !== 0 || b.y < b.maxDrop) {
                anyMoving = true;
            }
        } else {
            anyMoving = true;
        }

        if (!Number.isFinite(b.x)) b.x = 0;
        if (!Number.isFinite(b.y)) b.y = 0;
        if (!Number.isFinite(b.angle)) b.angle = 0;

        const cos = Math.cos(b.angle);
        const sin = Math.sin(b.angle);

        try {
            b.icon.setTransform_([cos, sin, -sin, cos, b.x, b.y]);
        } catch (e) {
            loopRunning = false;
            return;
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
        try {
            b.icon.setTransform_([1, 0, 0, 1, 0, 0]);
        } catch (e) {}
    }
    bodies = [];
}

function toggleGravity() {
    if (!pref("enabled")) {
        resetIcons();
        return;
    }
    if (!isFallen) {
        startPhysics();
    } else {
        resetIcons();
    }
}

function getTouchXY(touches, view) {
    try {
        if (!touches || !view) return null;
        const t = touches.anyObject();
        if (!t) return null;
        return readPoint(t.locationInView_(view));
    } catch (e) {
        return null;
    }
}

function findBodyAt(px, py) {
    let best = null;
    let bestDist = 75;
    for (const b of bodies) {
        if (!b) continue;
        const curX = b.origX + b.x;
        const curY = b.origY + b.y;
        const dx = px - curX;
        const dy = py - curY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < bestDist) {
            bestDist = dist;
            best = b;
        }
    }
    return best;
}

function handleBegan(self, orig, touches, event) {
    if (isFallen && pref("enabled")) {
        const pt = getTouchXY(touches, self);
        if (pt) {
            const hit = findBodyAt(pt.x, pt.y);
            if (hit) {
                draggedBody = hit;
                hit.delay = 0;
                hit.vx = 0;
                hit.vy = 0;
                hit.va = 0;
                dragLastX = pt.x;
                dragLastY = pt.y;
                wakeLoop();
                return; // не передаём в orig, чтобы не запускалось перелистывание страниц
            }
        }
    }
    orig(touches, event);
}

function handleMoved(self, orig, touches, event) {
    if (isFallen && draggedBody && pref("enabled")) {
        const now = Date.now();
        if (now - lastMoveTime < 30) return;
        lastMoveTime = now;

        const pt = getTouchXY(touches, self);
        if (pt) {
            const dx = pt.x - dragLastX;
            const dy = pt.y - dragLastY;
            if (Number.isFinite(dx) && Number.isFinite(dy)) {
                draggedBody.x += dx;
                draggedBody.y += dy;
                draggedBody.vx = dx * 0.85;
                draggedBody.vy = dy * 0.85;
                draggedBody.va = dx * 0.004;
                dragLastX = pt.x;
                dragLastY = pt.y;
                wakeLoop();
            }
        }
        return; // блокируем свайп страниц во время перетаскивания иконки
    }
    orig(touches, event);
}

function handleEnded(self, orig, touches, event) {
    if (draggedBody) {
        draggedBody = null;
        wakeLoop();
        orig(touches, event);
        return;
    }

    orig(touches, event);

    const now = Date.now();
    const diff = now - lastTapTime;
    // Защита (diff > 60 мс), чтобы два хука не приняли 1 палец за двойной тап
    if (diff > 60 && diff < 350) {
        lastTapTime = 0;
        toggleGravity();
    } else if (diff >= 350) {
        lastTapTime = now;
    }
}

hook("SBIconScrollView", "touchesBegan:withEvent:", handleBegan);
hook("SBIconScrollView", "touchesMoved:withEvent:", handleMoved);
hook("SBIconScrollView", "touchesEnded:withEvent:", handleEnded);
hook("SBIconScrollView", "touchesCancelled:withEvent:", handleEnded);

hook("SBRootFolderView", "touchesBegan:withEvent:", handleBegan);
hook("SBRootFolderView", "touchesMoved:withEvent:", handleMoved);
hook("SBRootFolderView", "touchesEnded:withEvent:", handleEnded);
hook("SBRootFolderView", "touchesCancelled:withEvent:", handleEnded);

onSwitch(() => {
    if (!pref("enabled")) resetIcons();
});
