// FallingIcons — безопасная физика (45 FPS с авто-сном) и точный пол над доком

let bodies = [];
let isFallen = false;
let loopRunning = false;
let lastTapTime = 0;

// Безопасные параметры (45 FPS вместо 120 FPS, чтобы не грузить SpringBoard)
const FPS_DT = 0.022;
const GRAVITY = 1.4;
const BOUNCE = 0.4;
const FRICTION = 0.96;

// Границы экрана iPhone 17 (в поинтах)
const SCREEN_W = 393;
const MARGIN_X = 16;
const TOP_LIMIT = 65;      // ниже Dynamic Island
const FLOOR_LIMIT = 685;   // ровно над доком (ниже не провалится ни одна иконка)

function readPoint(pt) {
    if (!pt) return { x: 0, y: 0 };
    if (Array.isArray(pt)) return { x: Number(pt[0]) || 0, y: Number(pt[1]) || 0 };
    return { x: Number(pt.x) || 0, y: Number(pt.y) || 0 };
}

function readRect(r) {
    if (!r) return { x: 0, y: 0, w: 60, h: 60 };
    if (Array.isArray(r)) {
        const o = readPoint(r[0]);
        const s = readPoint(r[1]);
        return { x: o.x, y: o.y, w: s.x || 60, h: s.y || 60 };
    }
    const o = readPoint(r.origin);
    const s = readPoint(r.size);
    return { x: o.x, y: o.y, w: s.x || 60, h: s.y || 60 };
}

function setHomeScrollEnabled(enabled) {
    const scrolls = views("SBIconScrollView");
    if (!scrolls) return;
    for (const sv of scrolls) {
        sv.setScrollEnabled_(enabled ? 1 : 0);
    }
}

function wakeLoop() {
    if (!loopRunning && isFallen && pref("enabled")) {
        loopRunning = true;
        stepPhysics();
    }
}

function startPhysics() {
    const list = views("SBIconView");
    if (!list || list.length === 0) return;

    bodies = [];
    for (const icon of list) {
        const rect = readRect(icon.frame());
        // Пропускаем иконки дока и невидимых страниц, чтобы не улетали вниз
        if (rect.y < 40 || rect.y > 670 || rect.x < -10 || rect.x > SCREEN_W) continue;

        bodies.push({
            icon: icon,
            origX: rect.x,
            origY: rect.y,
            w: rect.w,
            h: rect.h,
            x: 0,
            y: 0,
            vx: (Math.random() - 0.5) * 3,
            vy: (Math.random() - 0.5) * 2,
            angle: 0,
            va: (Math.random() - 0.5) * 0.03,
            delay: Math.floor(Math.random() * 12),
            dragging: false,
            lastTouchX: 0,
            lastTouchY: 0
        });
    }

    isFallen = true;
    setHomeScrollEnabled(false);
    wakeLoop();
}

function stepPhysics() {
    if (!loopRunning || !pref("enabled")) return;

    let anyMoving = false; // отслеживаем, движется ли хоть одна иконка

    for (const b of bodies) {
        if (b.delay > 0) {
            b.delay--;
            anyMoving = true;
            continue;
        }

        const minX = MARGIN_X - b.origX;
        const maxX = (SCREEN_W - MARGIN_X - b.w) - b.origX;
        const minY = TOP_LIMIT - b.origY;
        const maxY = Math.max(0, (FLOOR_LIMIT - b.h) - b.origY);

        if (!b.dragging) {
            b.vy += GRAVITY;
            b.vx *= FRICTION;
            b.x += b.vx;
            b.y += b.vy;
            b.angle += b.va;

            if (b.y >= maxY) {
                b.y = maxY;
                b.vy = -b.vy * BOUNCE;
                b.vx *= 0.85;
                b.va *= 0.65;

                if (Math.abs(b.vy) < 1.5) b.vy = 0;
                if (Math.abs(b.vx) < 0.3) b.vx = 0;
                if (Math.abs(b.va) < 0.01) b.va = 0;
            }

            if (b.y < minY) {
                b.y = minY;
                b.vy = -b.vy * BOUNCE;
            }

            if (b.x < minX) {
                b.x = minX;
                b.vx = -b.vx * BOUNCE;
            } else if (b.x > maxX) {
                b.x = maxX;
                b.vx = -b.vx * BOUNCE;
            }

            if (b.vy !== 0 || b.vx !== 0 || b.y < maxY) {
                anyMoving = true;
            }
        } else {
            anyMoving = true;
            if (b.x < minX) b.x = minX;
            if (b.x > maxX) b.x = maxX;
            if (b.y < minY) b.y = minY;
            if (b.y > maxY) b.y = maxY;
        }

        const cos = Math.cos(b.angle);
        const sin = Math.sin(b.angle);
        b.icon.setTransform_([cos, sin, -sin, cos, b.x, b.y]);
    }

    // Если все иконки легли на пол — полностью останавливаем цикл (0% нагрузки на CPU!)
    if (anyMoving) {
        after(FPS_DT, stepPhysics);
    } else {
        loopRunning = false;
    }
}

function resetIcons() {
    loopRunning = false;
    isFallen = false;
    setHomeScrollEnabled(true);
    for (const b of bodies) {
        b.icon.setTransform_([1, 0, 0, 1, 0, 0]);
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
        if (b.icon === icon) return b;
    }
    return null;
}

// Захват иконки пальцем
hook("SBIconView", "touchesBegan:withEvent:", (self, orig, touches, event) => {
    if (isFallen && pref("enabled")) {
        const b = getBody(self);
        if (b) {
            const touch = touches.anyObject();
            const pt = readPoint(touch.locationInView_(self.window()));
            b.dragging = true;
            b.delay = 0;
            b.vx = 0;
            b.vy = 0;
            b.va = 0;
            b.lastTouchX = pt.x;
            b.lastTouchY = pt.y;
            wakeLoop(); // будим физику только на время перетаскивания
            return;
        }
    }
    orig(touches, event);
});

// Перемещение за пальцем
hook("SBIconView", "touchesMoved:withEvent:", (self, orig, touches, event) => {
    if (isFallen && pref("enabled")) {
        const b = getBody(self);
        if (b && b.dragging) {
            const touch = touches.anyObject();
            const pt = readPoint(touch.locationInView_(self.window()));
            const dx = pt.x - b.lastTouchX;
            const dy = pt.y - b.lastTouchY;

            b.x += dx;
            b.y += dy;
            b.vx = dx * 0.65;
            b.vy = dy * 0.65;
            b.va = dx * 0.004;

            b.lastTouchX = pt.x;
            b.lastTouchY = pt.y;
            wakeLoop();
            return;
        }
    }
    orig(touches, event);
});

// Отпускание пальца
function releaseIcon(self, orig, touches, event) {
    if (isFallen && pref("enabled")) {
        const b = getBody(self);
        if (b && b.dragging) {
            b.dragging = false;
            wakeLoop();
            return;
        }
    }
    orig(touches, event);
}

hook("SBIconView", "touchesEnded:withEvent:", releaseIcon);
hook("SBIconView", "touchesCancelled:withEvent:", releaseIcon);

// Двойной тап по пустому месту экрана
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

