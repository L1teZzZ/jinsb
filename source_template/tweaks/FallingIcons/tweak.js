// FallingIcons — индивидуальный пол для каждого ряда (по center()) + перетаскивание/подброс

let bodies = [];
let isFallen = false;
let loopRunning = false;
let runId = 0;
let lastTapTime = 0;
let lastMoveTime = 0;

const FPS_DT = 0.033;
const GRAVITY = 2.4;
const BOUNCE = 0.42;
const FRICTION = 0.94;
const FLOOR_SCREEN_Y = 670; // уровень пола на экране (ровно над доком)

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

        // Безопасно узнаём начальную Y-координату центра каждой иконки/виджета
        let startY = 300;
        try {
            const c = readPoint(icon.center());
            if (c) startY = c.y;
        } catch (e) {}

        // Пропускаем иконки, которые уже лежат в доке (у них startY > 710)
        if (startY > 710) continue;

        // Индивидуальный запас падения до пола для каждого ряда!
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
            dragging: false,
            lastX: null,
            lastY: null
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

            // Индивидуальный пол для каждой иконки (ни одна не улетит ниже дока)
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

// Получаем палец из NSSet или NSArray безопасно
function extractTouch(touches) {
    if (!touches) return null;
    try {
        const arr = touches.allObjects ? touches.allObjects() : touches;
        if (arr && arr.count && arr.count() > 0) return arr.objectAtIndex_(0);
        if (Array.isArray(arr) && arr.length > 0) return arr[0];
        if (touches.anyObject) return touches.anyObject();
    } catch (e) {}
    return null;
}

function getScreenTouch(touches, iconView, body) {
    try {
        const touch = extractTouch(touches);
        if (!touch || !iconView || !body) return null;
        const local = readPoint(touch.locationInView_(iconView));
        if (!local) return null;
        const cos = Math.cos(body.angle);
        const sin = Math.sin(body.angle);
        return {
            x: body.x + (local.x * cos - local.y * sin),
            y: body.y + (local.x * sin + local.y * cos)
        };
    } catch (e) {
        return null;
    }
}

// Захват иконки пальцем
hook("SBIconView", "touchesBegan:withEvent:", (self, orig, touches, event) => {
    if (!isFallen || !pref("enabled")) {
        orig(touches, event);
        return;
    }
    const b = getBody(self);
    if (b) {
        const pt = getScreenTouch(touches, self, b);
        b.dragging = true;
        b.delay = 0;
        b.vx = 0;
        b.vy = -14; // если палец просто коснулся, иконка сразу реагирует подскоком
        b.va = (Math.random() - 0.5) * 0.12;
        b.lastX = pt ? pt.x : null;
        b.lastY = pt ? pt.y : null;
        wakeLoop();
        return;
    }
    orig(touches, event);
});

// Перемещение пальцем
hook("SBIconView", "touchesMoved:withEvent:", (self, orig, touches, event) => {
    if (!isFallen || !pref("enabled")) {
        orig(touches, event);
        return;
    }
    const b = getBody(self);
    if (b && b.dragging) {
        const now = Date.now();
        if (now - lastMoveTime < 25) return;
        lastMoveTime = now;

        const pt = getScreenTouch(touches, self, b);
        if (pt && b.lastX !== null && b.lastY !== null) {
            const dx = pt.x - b.lastX;
            const dy = pt.y - b.lastY;
            if (Number.isFinite(dx) && Number.isFinite(dy)) {
                b.x += dx;
                b.y += dy;
                b.vx = dx * 0.8;
                b.vy = dy * 0.8;
                b.va = dx * 0.005;
                b.lastX = pt.x;
                b.lastY = pt.y;
                wakeLoop();
            }
        }
        return;
    }
    orig(touches, event);
});

function releaseIcon(self, orig, touches, event) {
    if (!isFallen || !pref("enabled")) {
        orig(touches, event);
        return;
    }
    const b = getBody(self);
    if (b && b.dragging) {
        b.dragging = false;
        b.lastX = null;
        b.lastY = null;
        wakeLoop();
        return;
    }
    orig(touches, event);
}

hook("SBIconView", "touchesEnded:withEvent:", releaseIcon);
hook("SBIconView", "touchesCancelled:withEvent:", releaseIcon);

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
