/* Вкладки по location.hash. */
const VIEWS=['profile','order','sheet','draw'];
function route(){const v=VIEWS.includes(location.hash.slice(1))?location.hash.slice(1):'profile';VIEWS.forEach(k=>{$('#v-'+k).hidden=k!==v;const tb=$('#t-'+k);if(k===v)tb.setAttribute('aria-current','page');else tb.removeAttribute('aria-current')});if(v==='profile')requestAnimationFrame(drawMain);if(v==='order')renderOrder();if(v==='sheet')renderSheet();if(v==='draw'){skMode();requestAnimationFrame(skFit)}}
window.addEventListener('hashchange',()=>{route();window.scrollTo(0,0)});
