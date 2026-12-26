const form = document.querySelector('.controls')
const frame = document.querySelector('iframe')

form.addEventListener('change', () => {
  const { file, state } = Object.fromEntries(new FormData(form))
  const url = new URL(`demo/?file=${file}${state === 'plain' ? '&plain' : ''}`, location.href)
  frame.contentWindow.location.replace(url)
})
form.reset()

const pitch = document.querySelector('.pitch')
const coverWholeLines = () => {
  pitch.style.minHeight = ''
  pitch.style.minHeight = `${Math.ceil(pitch.offsetHeight / 20) * 20}px`
}
addEventListener('resize', coverWholeLines)
document.fonts.ready.then(coverWholeLines)

document.querySelector('.wall').textContent = await (await fetch('demo/forecast.json')).text()
