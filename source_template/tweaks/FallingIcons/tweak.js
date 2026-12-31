// FallingIcons — падение и возврат иконок при встряхивании iPhone

let icons = [];
let isFallen = false;
let isAnimating = false;

// Собираем все видимые иконки рабочего стола в массив
hook("SBIconView", "didMoveToWindow", (self, orig) => {
    orig();
    if (!icons.includes(self)) {
        icons.push(self);
    }
});

// Функция запуска падения или возврата
function toggleGravity() {
    if (!pref("enabled") || isAnimating || icons.length === 0) return;
    isAnimating = true;

    const steps = 25; // 0.5 сек на анимацию

    if (!isFallen) {
        // Падаем вниз
        icons.forEach((icon) => {
            const delay = Math.random() * 0.25;
            const maxTy = 480 + Math.random() * 140;
            const maxAngle = (Math.random() - 0.5) * 0.4;

            after(delay, () => {
                for (let i = 1; i <= steps; i++) {
                    after(i * 0.02, () => {
                        const progress = (i / steps) * (i / steps); // ускорение падения
                        const ty = maxTy * progress;
                        const angle = maxAngle * progress;
                        const cos = Math.cos(angle);
                        const sin = Math.sin(angle);
                        icon.setTransform_([cos, sin, -sin, cos, 0, ty]);
                    });
                }
            });
        });

        after(0.8, () => {
            isFallen = true;
            isAnimating = false;
        });
    } else {
        // Возвращаем все иконки в сетку
        icons.forEach((icon) => {
            icon.setTransform_([1, 0, 0, 1, 0, 0]);
        });
        isFallen = false;
        isAnimating = false;
    }
}

// Перехват жеста встряхивания (UIEventSubtypeMotionShake == 1)
function handleShake(self, orig, motion, event) {
    orig(motion, event);
    if (motion === 1) {
        toggleGravity();
    }
}

hook("UIWindow", "motionEnded_withEvent_", handleShake);
hook("SBHomeScreenWindow", "motionEnded_withEvent_", handleShake);
