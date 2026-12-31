// FallingIcons — без падения иконок дока + мгновенный подброс/перетаскивание через hitTest

let bodies = [];
let isFallen = false;
let loopRunning = false;
let runId = 0;
let lastTapTime = 0;
let lastHitTime = 0;
let activeBody = null;
let activeLastX = null;
let activeLastY = null;

const FPS_DT = 0.033;
const GRAVITY = 2.4;
const BOUNCE = 0.45;
const FRICTION = 0.94;
const FLOOR_SCREEN_Y = 665; // пол ровно над доком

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
    bodies = [];

    for (const icon of list) {
        if (!icon) continue;

        // 1. Отсеиваем иконки дока и папок по их расположению (location)
        let loc = "";
        try { loc = String(icon.location()); } catch (e) {}
        if (loc.includes("Dock") || loc.includes("Folder")) continue;

        // 2. Узнаём начальную высоту центра на рабочем столе
        let startY = 300;
        try {
            const c = readPoint(icon.center());
            if (c) startY = c.y;
        } catch (e) {}

        // Дополнительная страховка: если startY < 55 (контейнер дока), пропускаем
        if (startY < 55 || startY > 700) continue;

        const individualMaxDrop = Math.max(20, FLOOR_SCREEN_Y - startY);

        bodies.push({
            icon: icon,
            maxDrop: individualMaxDrop,
            x: 0,
            y: 0,
            vx: (Math.random() - 0.5) * 4,
            vy: 0,
            angle: 0,
            va: (Math.random() - 0.5) * 0.04,
            delay: Math.floor(Math.random() * 8),
            dragging: false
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

        if (!b.dragging) {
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

            if (b.y < -150) { b.y = -150; b.vy = -b.vy * BOUNCE; }
            if (b.x < -140) { b.x = -140; b.vx = -b.vx * BOUNCE; }
            if (b.x > 140) { b.x = 140; b.vx = -b.vx * BOUNCE; }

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
    activeBody = null;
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

function getBody(icon) {
    for (const b of bodies) {
        if (b && b.icon === icon) return b;
    }
    return null;
}

// Перехватываем касание прямо на этапе hitTest (срабатывает раньше всех системных жестов!)
hook("SBIconView", "hitTest:withEvent:", (self, orig, point, event) => {
    const hit = orig(point, event);
    if (isFallen && pref("enabled") && hit) {
        const b = getBody(self);
        if (b) {
            const now = Date.now();
            // Защита от двойного срабатывания hitTest за одно касание (iOS вызывает его дважды)
            if (now - lastHitTime > 120) {
                lastHitTime = now;
                b.delay = 0;
                b.vy = -22 - Math.random() * 6; // мощный подброс вверх при касании!
                b.vx = (Math.random() - 0.5) * 14; // случайный отскок влево или вправо
                b.va = (Math.random() - 0.5) * 0.25; // вращение в воздухе
                wakeLoop();
            }
            // Возвращаем null, чтобы при нажатии на упавшую иконку не открывалось приложение
            return null;
        }
    }
    return hit;
});

// Двойной тап по пустому месту экрана запускает или возвращает сетку
function onBgTouch(self, orig, touches, event) {
    orig(touches, event);
    const now = Date.now();
    if (now - lastTapTime < 350) {
        lastTapTime = 0;
        toggleGravity();
    } else {
        lastTapTime = now;
    }
}

hook("SBIconScrollView", "touchesEnded:withEvent:", onBgTouch);
hook("SBRootFolderView", "touchesEnded:withEvent:", onBgTouch);

onSwitch(() => {
    if (!pref("enabled")) resetIcons();
});
