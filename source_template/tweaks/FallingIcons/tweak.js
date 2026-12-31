// FallingIcons — 120 FPS, границы экрана iPhone 17 и перетаскивание/бросок пальцем

let bodies = [];
let isFallen = false;
let loopRunning = false;
let lastTapTime = 0;

// Физические константы под 120 FPS (шаг 8.3 мс)
const FPS_DT = 0.0083;
const GRAVITY = 0.24;      // плавное притяжение на 120 Гц
const BOUNCE = 0.45;       // упругость отскока от краёв экрана
const FRICTION = 0.985;    // сопротивление воздуха

// Размеры экрана iPhone 17 в поинтах (393 x 852) с учётом отступов от краёв и дока
const SCREEN_W = 393;
const SCREEN_H = 852;
const MARGIN_X = 12;
const TOP_LIMIT = 55;      // не залетаем под Dynamic Island
const BOTTOM_LIMIT = 740;  // не проваливаемся за нижний край / док

// Универсальное чтение CGPoint (массив [x, y] или объект {x, y})
function readPoint(pt) {
    if (!pt) return { x: 0, y: 0 };
    if (Array.isArray(pt)) return { x: Number(pt[0]) || 0, y: Number(pt[1]) || 0 };
    return { x: Number(pt.x) || 0, y: Number(pt.y) || 0 };
}

// Универсальное чтение CGRect ([[x, y], [w, h]] или {origin, size})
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

// Включаем/выключаем свайп страниц рабочего стола, чтобы он не мешал таскать иконки
function setHomeScrollEnabled(enabled) {
    const scrolls = views("SBIconScrollView");
    if (!scrolls) return;
    for (const sv of scrolls) {
        sv.setScrollEnabled_(enabled ? 1 : 0);
    }
}

function startPhysics() {
    if (loopRunning) return;
    const list = views("SBIconView");
    if (!list || list.length === 0) return;

    bodies = [];
    for (const icon of list) {
        // Считываем исходную позицию иконки на экране
        const rect = readRect(icon.frame());
        bodies.push({
            icon: icon,
            origX: rect.x,
            origY: rect.y,
            w: rect.w,
            h: rect.h,
            x: 0,
            y: 0,
            vx: (Math.random() - 0.5) * 2.5,
            vy: (Math.random() - 0.5) * 1.5,
            angle: 0,
            va: (Math.random() - 0.5) * 0.02,
            delay: Math.floor(Math.random() * 25), // задержка старта до 0.2 сек
            dragging: false,
            lastTouchX: 0,
            lastTouchY: 0
        });
    }

    isFallen = true;
    loopRunning = true;
    setHomeScrollEnabled(false);
    stepPhysics();
}

function stepPhysics() {
    if (!loopRunning || !pref("enabled")) return;

    for (const b of bodies) {
        if (b.delay > 0) {
            b.delay--;
            continue;
        }

        // Расчёт точных допустимых смещений для конкретной иконки, чтобы она не вышла за экран
        const minX = MARGIN_X - b.origX;
        const maxX = (SCREEN_W - MARGIN_X - b.w) - b.origX;
        const minY = TOP_LIMIT - b.origY;
        const maxY = (BOTTOM_LIMIT - b.h) - b.origY;

        if (!b.dragging) {
            b.vy += GRAVITY;
            b.vx *= FRICTION;
            b.x += b.vx;
            b.y += b.vy;
            b.angle += b.va;

            // Пол (нижняя граница экрана)
            if (b.y > maxY) {
                b.y = maxY;
                b.vy = -b.vy * BOUNCE;
                b.vx *= 0.88;
                b.va *= 0.7;

                if (Math.abs(b.vy) < 0.6) b.vy = 0;
                if (Math.abs(b.vx) < 0.15) b.vx = 0;
                if (Math.abs(b.va) < 0.005) b.va = 0;
            }

            // Потолок (Dynamic Island)
            if (b.y < minY) {
                b.y = minY;
                b.vy = -b.vy * BOUNCE;
            }

            // Левая и правая стенки экрана
            if (b.x < minX) {
                b.x = minX;
                b.vx = -b.vx * BOUNCE;
            } else if (b.x > maxX) {
                b.x = maxX;
                b.vx = -b.vx * BOUNCE;
            }
        } else {
            // Пока держим пальцем — тоже не даём вытащить за пределы экрана
            if (b.x < minX) b.x = minX;
            if (b.x > maxX) b.x = maxX;
            if (b.y < minY) b.y = minY;
            if (b.y > maxY) b.y = maxY;
        }

        const cos = Math.cos(b.angle);
        const sin = Math.sin(b.angle);
        b.icon.setTransform_([cos, sin, -sin, cos, b.x, b.y]);
    }

    // 120 FPS (8.3 мс)
    after(FPS_DT, stepPhysics);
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

// 1. Захват иконки пальцем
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
            return;
        }
    }
    orig(touches, event);
});

// 2. Перемещение за пальцем в координатах окна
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
            b.vx = dx * 0.55; // импульс броска под 120 FPS
            b.vy = dy * 0.55;
            b.va = dx * 0.003;

            b.lastTouchX = pt.x;
            b.lastTouchY = pt.y;
            return;
        }
    }
    orig(touches, event);
});

// 3. Отпускание пальца -> полёт по инерции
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

