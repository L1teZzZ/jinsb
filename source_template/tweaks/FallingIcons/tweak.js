// FallingIcons — падение и возврат иконок по двойному тапу по обоям

let icons = [];
let isFallen = false;
let isAnimating = false;
let lastTapTime = 0;

hook("SBIconView", "didMoveToWindow", (self, orig) => {
    orig();
    if (!icons.includes(self)) {
        icons.push(self);
    }
});

function toggleGravity() {
    if (!pref("enabled") || isAnimating || icons.length === 0) return;
    isAnimating = true;

    const steps = 25;

    if (!isFallen) {
        icons.forEach((icon) => {
            const delay = Math.random() * 0.25;
            const maxTy = 480 + Math.random() * 140;
            const maxAngle = (Math.random() - 0.5) * 0.4;

            after(delay, () => {
                for (let i = 1; i <= steps; i++) {
                    after(i * 0.02, () => {
                        const progress = (i / steps) * (i / steps);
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
        icons.forEach((icon) => {
            icon.setTransform_([1, 0, 0, 1, 0, 0]);
        });
        isFallen = false;
        isAnimating = false;
    }
}

// Ловим двойной тап по пустому месту экрана (таймаут 350 мс между нажатиями)
function handleTouch(self, orig, touches, event) {
    orig(touches, event);
    const now = Date.now();
    if (now - lastTapTime < 350) {
        lastTapTime = 0;
        toggleGravity();
    } else {
        lastTapTime = now;
    }
}

hook("SBIconScrollView", "touchesEnded_withEvent_", handleTouch);
hook("SBRootFolderView", "touchesEnded_withEvent_", handleTouch);
