// FallingIcons — гравитация иконок рабочего стола для jinsb (iOS 27)
//  • Двойной тап по пустому месту → иконки текущей страницы падают (30 FPS)
//  • Отсев дока (y<60) и соседних страниц (x<0 || x>393)
//  • Перетаскивание пальцем с инерцией, отскок от краёв, падение обратно
//  • Цикл анимации полностью останавливается в покое (0% CPU), автосброс 16 с
//  • Все вызовы ObjC в try/catch, все координаты через Number.isFinite

// === Константы ===
const FPS_DT       = 0.033;   // 30 FPS
const GRAVITY      = 2.4;
const BOUNCE       = 0.45;
const FRICTION     = 0.94;
const FLOOR_Y      = 665;     // пол ровно над доком
const WALL_L       = 35;
const WALL_R       = 358;
const WALL_T       = 75;
const SCREEN_W     = 393;
const SCREEN_H     = 852;
const MAX_ANIM_MS  = 18000;   // защита от деаллокации иконок
const AUTO_RESET_S = 16;      // автосброс в покое
const REST_VY      = 2.0;
const REST_VX      = 0.4;
const REST_VA      = 0.015;
const HIT_RADIUS   = 85;

// === Состояние ===
let bodies = [];
let isFallen = false;
let loopRunning = false;
let runId = 0;
let animStartTs = 0;
let lastTapTime = 0;
let lastToggleTime = 0;
let lastMoveTime = 0;
let draggedBody = null;
let panLastX = 0;
let panLastY = 0;
let touchDownX = 0;
let touchDownY = 0;
let resetToken = 0;
let panDisabled = false;
let scrollViewRef = null;

// === Утилиты ===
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

function cancelAutoReset() {
    resetToken++;
}

function scheduleAutoReset() {
    const myToken = ++resetToken;
    after(AUTO_RESET_S, () => {
        if (myToken !== resetToken) return;
        if (isFallen && pref("enabled") && !draggedBody) resetIcons();
    });
}

function disablePan(self) {
    try {
        if (!self) return;
        const rec = self.panGestureRecognizer && self.panGestureRecognizer();
        if (rec && rec.setEnabled_) {
            rec.setEnabled_(false);
            panDisabled = true;
        }
    } catch (e) {}
}

function enablePan(self) {
    if (!panDisabled) return;
    try {
        if (self) {
            const rec = self.panGestureRecognizer && self.panGestureRecognizer();
            if (rec && rec.setEnabled_) rec.setEnabled_(true);
        }
    } catch (e) {}
    panDisabled = false;
}

function wakeLoop() {
    if (!loopRunning && isFallen && pref("enabled")) {
        loopRunning = true;
        runId++;
        stepPhysics(runId);
    }
}

// === Запуск / сброс ===
function startPhysics() {
    let list = null;
    try { list = views("SBIconView"); } catch (e) { return; }
    if (!list || list.length === 0) return;

    runId++;
    loopRunning = false;
    draggedBody = null;

    // Сброс предыдущих тел
    for (const ob of bodies) {
        if (ob && ob.icon) {
            try { ob.icon.setTransform_([1, 0, 0, 1, 0, 0]); } catch (e) {}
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
            startX = c.x;
            startY = c.y;
        } catch (e) { continue; }

        // Фильтр: не док (y<60), не соседние страницы (x<0 || x>393), не край экрана
        if (startY < 60) continue;
        if (startX < 0 || startX > SCREEN_W) continue;
        if (startY > 700) continue;

        const maxDrop = Math.max(20, FLOOR_Y - startY);

        bodies.push({
            icon: icon,
            origX: startX,
            origY: startY,
            maxDrop: maxDrop,
            x: 0, y: 0,
            vx: (Math.random() - 0.5) * 4,
            vy: 0,
            angle: 0,
            va: (Math.random() - 0.5) * 0.04,
            delay: Math.floor(Math.random() * 8),
            rest: false
        });

        // Отключаем интерактивность: touch должен проходить на скроллвью
        try { icon.setUserInteractionEnabled_(false); } catch (e) {}
    }

    if (bodies.length === 0) return;

    isFallen = true;
    animStartTs = Date.now();
    wakeLoop();
}

function resetIcons() {
    runId++;
    loopRunning = false;
    isFallen = false;
    draggedBody = null;
    cancelAutoReset();

    for (const b of bodies) {
        if (!b || !b.icon) continue;
        try { b.icon.setTransform_([1, 0, 0, 1, 0, 0]); } catch (e) {}
        try { b.icon.setUserInteractionEnabled_(true); } catch (e) {}
    }
    bodies = [];

    if (panDisabled && scrollViewRef) enablePan(scrollViewRef);
}

function toggleGravity() {
    const now = Date.now();
    if (now - lastToggleTime < 500) return; // дебаунс
    lastToggleTime = now;

    if (!pref("enabled")) { resetIcons(); return; }
    if (!isFallen) startPhysics(); else resetIcons();
}

// === Физика ===
function stepPhysics(currentRunId) {
    if (currentRunId !== runId || !loopRunning || !pref("enabled")) return;

    if (Date.now() - animStartTs > MAX_ANIM_MS) {
        resetIcons();
        return;
    }

    let anyMoving = false;

    for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (!b || !b.icon) continue;

        if (b.delay > 0) {
            b.delay--;
            anyMoving = true;
            continue;
        }

        if (draggedBody !== b) {
            if (!b.rest) {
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
                    if (Math.abs(b.vy) < REST_VY) b.vy = 0;
                    if (Math.abs(b.vx) < REST_VX) b.vx = 0;
                    if (Math.abs(b.va) < REST_VA) b.va = 0;
                }

                const minX = WALL_L - b.origX;
                const maxX = WALL_R - b.origX;
                const minY = WALL_T - b.origY;

                if (b.y < minY) { b.y = minY; b.vy = -b.vy * BOUNCE; }
                if (b.x < minX) { b.x = minX; b.vx = -b.vx * BOUNCE; }
                if (b.x > maxX) { b.x = maxX; b.vx = -b.vx * BOUNCE; }

                if (b.y >= b.maxDrop - 0.5 &&
                    Math.abs(b.vy) < 0.1 &&
                    Math.abs(b.vx) < 0.1 &&
                    Math.abs(b.va) < 0.005) {
                    b.vy = 0; b.vx = 0; b.va = 0;
                    b.rest = true;
                } else {
                    anyMoving = true;
                }
            }
        } else {
            anyMoving = true;
        }

        // Санитизация перед setTransform_
        if (!Number.isFinite(b.x)) b.x = 0;
        if (!Number.isFinite(b.y)) b.y = 0;
        if (!Number.isFinite(b.angle)) b.angle = 0;

        const cos = Math.cos(b.angle);
        const sin = Math.sin(b.angle);
        if (!Number.isFinite(cos) || !Number.isFinite(sin) ||
            !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;

        try {
            b.icon.setTransform_([cos, sin, -sin, cos, b.x, b.y]);
        } catch (e) {}
    }

    if (anyMoving) {
        after(FPS_DT, () => stepPhysics(currentRunId));
    } else {
        loopRunning = false;
        scheduleAutoReset();
    }
}

// === Hit-test ===
function findBodyAt(px, py) {
    let best = null;
    let bestDist = HIT_RADIUS;
    for (const b of bodies) {
        if (!b) continue;
        const curX = b.origX + b.x;
        const curY = b.origY + b.y;
        const dx = px - curX;
        const dy = py - curY;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < bestDist) {
            bestDist = d;
            best = b;
        }
    }
    return best;
}

// === Перетаскивание ===
function moveBodyTo(pt) {
    if (!draggedBody || !pt) return;
    const dx = pt.x - panLastX;
    const dy = pt.y - panLastY;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    if (Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3) return;

    draggedBody.x += dx;
    draggedBody.y += dy;
    draggedBody.vx = dx * 0.9;
    draggedBody.vy = dy * 0.9;
    draggedBody.va = dx * 0.004;
    draggedBody.rest = false;
    panLastX = pt.x;
    panLastY = pt.y;
    wakeLoop();
}

function grabBody(b, pt, self) {
    draggedBody = b;
    b.delay = 0;
    b.vx = 0; b.vy = 0; b.va = 0;
    b.rest = false;
    panLastX = pt.x;
    panLastY = pt.y;
    cancelAutoReset();
    if (self) disablePan(self);
    wakeLoop();
}

function releaseBody(self) {
    if (!draggedBody) return;
    const b = draggedBody;
    if (Math.abs(b.vx) < 0.1 && Math.abs(b.vy) < 0.1) {
        b.vx = 0; b.vy = 0; b.va = 0;
        b.rest = true;
    }
    draggedBody = null;
    if (self) enablePan(self);
    wakeLoop();
}

// === Хуки ===

// Блокировка скролла во время перетаскивания
hook("SBIconScrollView", "setContentOffset:", (self, orig, offset) => {
    if (isFallen && draggedBody && pref("enabled")) return;
    orig(offset);
});

// touchesBegan — захват тела
hook("SBIconScrollView", "touchesBegan:withEvent:", (self, orig, touches, event) => {
    orig(touches, event);
    if (!pref("enabled")) return;
    if (self) scrollViewRef = self;
    try {
        const touch = touches && touches.anyObject ? touches.anyObject() : null;
        if (!touch) return;
        const pt = readPoint(touch.locationInView_(self));
        if (!pt) return;

        touchDownX = pt.x;
        touchDownY = pt.y;

        if (isFallen) {
            const hit = findBodyAt(pt.x, pt.y);
            if (hit) grabBody(hit, pt, self);
        }
    } catch (e) {}
});

// touchesMoved — движение тела
hook("SBIconScrollView", "touchesMoved:withEvent:", (self, orig, touches, event) => {
    orig(touches, event);
    if (!isFallen || !pref("enabled") || !draggedBody) return;
    try {
        const touch = touches && touches.anyObject ? touches.anyObject() : null;
        if (!touch) return;
        const pt = readPoint(touch.locationInView_(self));
        if (!pt) return;
        const now = Date.now();
        if (now - lastMoveTime < 20) return;
        lastMoveTime = now;
        moveBodyTo(pt);
    } catch (e) { releaseBody(self); }
});

// touchesEnded — релиз + двойной тап
hook("SBIconScrollView", "touchesEnded:withEvent:", (self, orig, touches, event) => {
    orig(touches, event);
    if (!pref("enabled")) return;
    try {
        if (draggedBody) {
            releaseBody(self);
            return;
        }
        const touch = touches && touches.anyObject ? touches.anyObject() : null;
        if (!touch) return;
        const pt = readPoint(touch.locationInView_(self));
        if (!pt) return;

        const ddx = pt.x - touchDownX;
        const ddy = pt.y - touchDownY;
        if (Math.sqrt(ddx * ddx + ddy * ddy) > 10) return; // не тап

        const now = Date.now();
        const diff = now - lastTapTime;
        if (diff > 60 && diff < 400) {
            lastTapTime = 0;
            toggleGravity();
        } else {
            lastTapTime = now;
        }
    } catch (e) {}
});

// SBRootFolderView — двойной тап вне скроллвью (зона дока)
hook("SBRootFolderView", "touchesEnded:withEvent:", (self, orig, touches, event) => {
    orig(touches, event);
    if (!pref("enabled") || draggedBody) return;
    try {
        const now = Date.now();
        const diff = now - lastTapTime;
        if (diff > 60 && diff < 400) {
            lastTapTime = 0;
            toggleGravity();
        } else {
            lastTapTime = now;
        }
    } catch (e) {}
});

// Pan-хук — резервный путь перетаскивания (если pan всё же активируется)
function onScrollPan(self, orig, pan) {
    if (pref("enabled") && isFallen && pan) {
        try {
            const state = Number(pan.state());
            const pt = readPoint(pan.locationInView_(self));

            if (state === 1 && pt && !draggedBody) {
                const hit = findBodyAt(pt.x, pt.y);
                if (hit) grabBody(hit, pt, self);
            } else if (state === 2 && draggedBody && pt) {
                moveBodyTo(pt);
            } else if ((state === 3 || state === 4 || state === 5) && draggedBody) {
                releaseBody(self);
            }
        } catch (e) {}
    }
    orig(pan);
}

try { hook("SBIconScrollView", "handlePan:",  onScrollPan); } catch (e) {}
try { hook("SBIconScrollView", "_handlePan:", onScrollPan); } catch (e) {}

// Мгновенный сброс при выключении твика
onSwitch(() => {
    if (!pref("enabled")) resetIcons();
});
