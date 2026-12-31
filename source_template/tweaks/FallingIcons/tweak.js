// FallingIcons — гравитация, перетаскивание пальцем и бросок с инерцией

let bodies = [];
let isFallen = false;
let loopRunning = false;
let lastTapTime = 0;

// Физические константы (60 FPS)
const GRAVITY = 0.85;      // притяжение вниз
const BOUNCE = 0.45;       // упругость отскока от пола и стен
const FRICTION = 0.96;     // сопротивление воздуха / трение об пол
const FLOOR_Y = 520;       // нижняя граница падения

function startPhysics() {
    if (loopRunning) return;
    const list = views("SBIconView");
    if (!list || list.length === 0) return;

    bodies = [];
    for (const icon of list) {
        bodies.push({
            icon: icon,
            x: 0,
            y: 0,
            vx: (Math.random() - 0.5) * 4,
            vy: (Math.random() - 0.5) * 3,
            angle: 0,
            va: (Math.random() - 0.5) * 0.04,
            delay: Math.floor(Math.random() * 15),
            dragging: false,
            lastTouchX: 0,
            lastTouchY: 0
        });
    }

    isFallen = true;
    loopRunning = true;
    stepPhysics();
}

function stepPhysics() {
    if (!loopRunning || !pref("enabled")) return;

    for (const b of bodies) {
        if (b.delay > 0) {
            b.delay--;
            continue;
        }

        // Если иконку сейчас держат пальцем — физику к ней не применяем
        if (!b.dragging) {
            b.vy += GRAVITY;
            b.vx *= FRICTION;
            b.x += b.vx;
            b.y += b.vy;
            b.angle += b.va;

            // Отскок от нижнего края
            if (b.y > FLOOR_Y) {
                b.y = FLOOR_Y;
                b.vy = -b.vy * BOUNCE;
                b.vx *= 0.85;
                b.va *= 0.6;

                if (Math.abs(b.vy) < 1.2) b.vy = 0;
                if (Math.abs(b.vx) < 0.3) b.vx = 0;
                if (Math.abs(b.va) < 0.01) b.va = 0;
            }

            // Отскок от потолка (чтобы не улетали слишком высоко при броске)
            if (b.y < -120) {
                b.y = -120;
                b.vy = -b.vy * BOUNCE;
            }

            // Отскок от левого и правого краёв экрана
            if (b.x < -160) {
                b.x = -160;
                b.vx = -b.vx * BOUNCE;
            } else if (b.x > 160) {
                b.x = 160;
                b.vx = -b.vx * BOUNCE;
            }
        }

        const cos = Math.cos(b.angle);
        const sin = Math.sin(b.angle);
        b.icon.setTransform_([cos, sin, -sin, cos, b.x, b.y]);
    }

    after(0.016, stepPhysics);
}

function resetIcons() {
    loopRunning = false;
    isFallen = false;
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

// 1. Захват иконки пальцем
hook("SBIconView", "touchesBegan:withEvent:", (self, orig, touches, event) => {
    if (isFallen && pref("enabled")) {
        const b = getBody(self);
        if (b) {
            const touch = touches.anyObject();
            const pt = touch.locationInView_(self.superview());
            b.dragging = true;
            b.vx = 0;
            b.vy = 0;
            b.va = 0;
            b.lastTouchX = pt.x;
            b.lastTouchY = pt.y;
            return;
        }
    }
    orig(touches, event);
});

// 2. Перемещение иконки вслед за пальцем + расчёт скорости броска
hook("SBIconView", "touchesMoved:withEvent:", (self, orig, touches, event) => {
    if (isFallen && pref("enabled")) {
        const b = getBody(self);
        if (b && b.dragging) {
            const touch = touches.anyObject();
            const pt = touch.locationInView_(self.superview());
            const dx = pt.x - b.lastTouchX;
            const dy = pt.y - b.lastTouchY;

            b.x += dx;
            b.y += dy;
            b.vx = dx * 0.8; // запоминаем скорость пальца для броска
            b.vy = dy * 0.8;
            b.va = dx * 0.005; // лёгкий наклон при движении вбок

            b.lastTouchX = pt.x;
            b.lastTouchY = pt.y;
            return;
        }
    }
    orig(touches, event);
});

// 3. Отпускание иконки (полёт по инерции и падение)
function releaseIcon(self, orig, touches, event) {
    if (isFallen && pref("enabled")) {
        const b = getBody(self);
        if (b && b.dragging) {
            b.dragging = false;
            return;
        }
    }
    orig(touches, event);
}

hook("SBIconView", "touchesEnded:withEvent:", releaseIcon);
hook("SBIconView", "touchesCancelled:withEvent:", releaseIcon);

// Двойной тап по пустому месту экрана запускает падение или возвращает сетку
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
