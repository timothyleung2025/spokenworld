const fonts = ['Georgia', 'Arial', 'Courier New', 'Palatino', 'Trebuchet MS', 'Times New Roman'];

export function bindCollectionFont(trigger, target = trigger, options) {
  const changeFont = () => {
    const current = target.style.getPropertyValue('--collection-font') || fonts[0];
    const choices = fonts.filter(font => font !== current);
    target.style.setProperty('--collection-font', choices[Math.floor(Math.random() * choices.length)]);
  };

  trigger.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'touch') changeFont();
  }, options);
  trigger.addEventListener('focus', () => {
    if (trigger.matches(':focus-visible')) changeFont();
  }, options);
}
