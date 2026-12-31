// FallingIcons — падение и возврат иконок рабочего стола

let isFallen = false;
let isAnimating = false;
let lastTapTime = 0;

function dropIcons() {
    if (isAnimating) return;
    const list = views("SBIconView");
    if (!list || list.length === 0) return;
    isAnimating = true;

    const steps = 20;
    for (const icon of list) {
        const delay = Math.random() * 0.25;
        const maxTy = 450 + Math.random() * 150;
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
    }

    after(0.7, () => {
        isFallen = true;
        isAnimating = false;
    });
}

function resetIcons() {
    const list = views("SBIconView");
    if (!list) return;
    for (const icon of list) {
        icon.setTransform_([1, 0, 0, 1, 0, 0]);
    }
    isFallen = false;
    isAnimating = false;
}

function toggleGravity() {
    if (!pref("enabled")) {
        resetIcons();
        return;
    }
    if (!isFallen) {
        dropIcons();
    } else {
        resetIcons();
    }
}

// Двоеточия в названии метода — строго как в LabelFade!
function onTouch(self, orig, touches, event) {
    orig(touches, event);
    const now = Date.now();
    if (now - lastTapTime < 350) {
        lastTapTime = 0;
        toggleGravity();
    } else {
        lastTapTime = now;
    }
}

hook("SBIconScrollView", "touchesEnded:withEvent:", onTouch);
hook("SBRootFolderView", "touchesEnded:withEvent:", onTouch);

// При переключении тумблера в jinsb сразу возвращаем иконки на место
onSwitch(() => {
    if (!pref("enabled")) resetIcons();
});
