// FallingIcons — иконки рабочего стола падают со случайной задержкой и через 2.5 сек возвращаются на место
// Используется синтаксис jinsb: hook / after / setTransform_

hook("SBIconView", "didMoveToWindow", (self, orig) => {
    orig(); // сначала выполняем оригинальную логику
    if (!pref("enabled")) return;

    // Только когда视图 действительно добавлен в окно (видим)
    if (!self.window) return;

    // Случайная задержка 0.0 ~ 0.4 сек, чтобы иконки падали не одновременно
    const delay = Math.random() * 0.4;

    after(delay, () => {
        // Случайное смещение по Y на 500 ~ 600 pt
        const ty = 500 + Math.random() * 100;

        // Случайный небольшой поворот (-0.1 ~ 0.1 радиана)
        const angle = (Math.random() - 0.5) * 0.2;

        // Формируем CGAffineTransform: [a, b, c, d, tx, ty]
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const transform = [cos, sin, -sin, cos, 0, ty];

        self.setTransform_(transform);

        // Через 2.5 сек принудительно возвращаем на место, чтобы рабочий стол не завис
        after(2.5, () => {
            self.setTransform_([1, 0, 0, 1, 0, 0]); // Identity
        });
    });
});
