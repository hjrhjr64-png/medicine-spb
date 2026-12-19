const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const mobile = window.matchMedia('(max-width: 620px)');
const motion = window.gsap;
const scrollTrigger = window.ScrollTrigger;

if (motion && scrollTrigger) motion.registerPlugin(scrollTrigger);

const pageScroll = window.Lenis ? new window.Lenis({ autoRaf: true, lerp: .105 }) : null;
if (pageScroll && scrollTrigger) pageScroll.on('scroll', () => scrollTrigger.update());

function clearPageMomentum() {
  if (document.querySelector('dialog[open]')) return;
  pageScroll?.stop();
  pageScroll?.start();
}

// Late fonts or a ScrollTrigger refresh can move the target after a menu jump.
function keepHeaderTarget(hash) {
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => controller.abort();
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    window.addEventListener(type, cancel, { signal, passive: true });
  }
  window.addEventListener('load', async () => {
    await document.fonts.ready;
    // Wait until the browser has painted the refreshed layout.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (signal.aborted) return;
    cancel();
    if (location.hash !== hash) return;
    const target = document.querySelector(hash);
    const top = target.querySelector('h2').getBoundingClientRect().top;
    if (top < header.offsetHeight || top > innerHeight / 2) {
      target.scrollIntoView({ behavior: 'instant' });
    }
  }, { signal, once: true });
}

document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const link = event.target.closest('a[href^="#"]');
  if (!link) return;
  clearPageMomentum();

  // ScrollTrigger refreshes on load and can interrupt a long native smooth scroll.
  if (document.readyState !== 'complete' && link.closest('.header, .site-menu') &&
      (link.hash === '#process' || link.hash === '#vacancy-catalog')) {
    const root = document.documentElement;
    const previous = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    requestAnimationFrame(() => { root.style.scrollBehavior = previous; });
    keepHeaderTarget(link.hash);
  }
});
window.addEventListener('popstate', clearPageMomentum);

function showDialog(dialog) {
  pageScroll?.stop();
  dialog.showModal();
}

document.querySelectorAll('dialog').forEach((dialog) => dialog.addEventListener('close', () => {
  if (!document.querySelector('dialog[open]')) pageScroll?.start();
}));

const header = document.querySelector('.header');
let headerScrollY = Math.max(0, window.scrollY);
let headerFrame = 0;

function updateHeader() {
  headerFrame = 0;
  const scrollY = Math.max(0, window.scrollY);
  const change = scrollY - headerScrollY;
  headerScrollY = scrollY;

  if (scrollY === 0) {
    header.classList.remove('is-hidden', 'is-scrolled');
  } else if (change > 0) {
    header.classList.add('is-hidden');
  } else if (change < 0) {
    header.classList.add('is-scrolled');
    header.classList.remove('is-hidden');
  }
}

window.addEventListener('scroll', () => {
  if (!headerFrame) headerFrame = requestAnimationFrame(updateHeader);
}, { passive: true });
header.addEventListener('focusin', (event) => {
  if (!event.target.matches(':focus-visible')) return;
  header.classList.toggle('is-scrolled', window.scrollY > 0);
  header.classList.remove('is-hidden');
});
header.classList.toggle('is-scrolled', headerScrollY > 0);

const menu = document.querySelector('#site-menu');
const menuButton = document.querySelector('#menu-button');
const compactHeader = window.matchMedia('(max-width: 900px)');

menuButton.addEventListener('click', () => {
  menuButton.focus({ preventScroll: true });
  showDialog(menu);
  menuButton.setAttribute('aria-expanded', 'true');
});
menu.addEventListener('click', (event) => {
  if (event.target.closest('a')) menu.close();
});
menu.addEventListener('close', () => {
  menuButton.setAttribute('aria-expanded', 'false');
});
compactHeader.addEventListener('change', () => {
  if (!compactHeader.matches && menu.open) menu.close();
});

const stage = document.querySelector('.job-stage');
const track = document.querySelector('.job-track');
const jobSlides = document.querySelector('.job-slides');
const slides = [...document.querySelectorAll('[data-job]')];
const jobControls = document.querySelector('.job-controls');
const jobCurrent = document.querySelector('#job-current');
const jobArrows = [...document.querySelectorAll('[data-job-move]')];
const gallery = document.createElement('div');
const previousJobNumber = document.createElement('span');
const jobPhotos = slides.map((slide) => slide.querySelector('img'));
// The first and last cards are also visible while the stage enters and leaves.
const jobStep = () => Math.round(innerHeight * .72);
let selectedJob = -1;
let jobScroll = null;
let jobTransition = null;

gallery.className = 'job-gallery';
gallery.setAttribute('aria-hidden', 'true');
gallery.append(...jobPhotos);
jobSlides.prepend(gallery);

const jobPhotoObserver = new IntersectionObserver(([entry], observer) => {
  if (!entry.isIntersecting) return;
  jobPhotos.forEach((photo) => { photo.loading = 'eager'; });
  observer.disconnect();
}, { rootMargin: '550px 0px' });
jobPhotoObserver.observe(stage);

previousJobNumber.className = 'job-index-old';
previousJobNumber.setAttribute('aria-hidden', 'true');
previousJobNumber.hidden = true;
jobCurrent.before(previousJobNumber);

function slideParts(slide) {
  return {
    title: slide.querySelectorAll('.job-line > *'),
    details: slide.querySelectorAll('.job-copy > p'),
    button: slide.querySelector('[data-apply]')
  };
}

function selectJob(index, animate = true) {
  const boundedIndex = Math.max(0, Math.min(index, slides.length - 1));
  if (boundedIndex === selectedJob) return;
  jobTransition?.progress(1);

  const outgoingIndex = selectedJob;
  const direction = Math.sign(boundedIndex - outgoingIndex);
  selectedJob = boundedIndex;
  slides.forEach((slide, position) => {
    const active = position === selectedJob;
    slide.hidden = !active;
    slide.inert = !active;
    jobPhotos[position].classList.toggle('is-current', active);
  });
  previousJobNumber.textContent = jobCurrent.textContent;
  jobCurrent.textContent = String(selectedJob + 1).padStart(2, '0');
  jobArrows[0].disabled = selectedJob === 0;
  jobArrows[1].disabled = selectedJob === slides.length - 1;
  const currentPhoto = jobPhotos[selectedJob];
  if (outgoingIndex !== -1) currentPhoto.loading = 'eager';

  if (!motion || !animate || reducedMotion.matches || outgoingIndex === -1) return;

  const outgoingSlide = slides[outgoingIndex];
  const outgoingPhoto = jobPhotos[outgoingIndex];
  const outgoing = slideParts(outgoingSlide);
  const incoming = slideParts(slides[selectedJob]);
  outgoingSlide.classList.add('is-leaving');
  outgoingSlide.setAttribute('aria-hidden', 'true');
  outgoingPhoto.classList.add('is-leaving');
  previousJobNumber.hidden = false;

  jobTransition = motion.timeline({
    onComplete: () => {
      outgoingSlide.classList.remove('is-leaving');
      outgoingSlide.removeAttribute('aria-hidden');
      outgoingPhoto.classList.remove('is-leaving');
      previousJobNumber.hidden = true;
      motion.set([
        ...outgoing.title, ...outgoing.details, ...incoming.title, ...incoming.details,
        outgoing.button, incoming.button, previousJobNumber, jobCurrent, currentPhoto
      ], { clearProps: 'transform,opacity' });
      jobTransition = null;
    }
  })
    .to(outgoing.title, { yPercent: -112 * direction, duration: .36, stagger: .043, ease: 'power2.in' }, 0)
    .to(outgoing.details, { opacity: 0, y: -15 * direction, duration: .22, ease: 'power2.in' }, 0)
    .to(outgoing.button, { yPercent: -132 * direction, duration: .34, ease: 'power2.in' }, .04)
    .to(previousJobNumber, { yPercent: -105 * direction, duration: .4, ease: 'power2.inOut' }, 0)
    .fromTo(currentPhoto, { yPercent: 100 * direction, scale: 1.1 }, {
      yPercent: 0, scale: 1, duration: .94, ease: 'power3.inOut'
    }, 0)
    .fromTo(incoming.title, { yPercent: 112 * direction }, {
      yPercent: 0, duration: .56, stagger: .052, ease: 'power3.out'
    }, .25)
    .fromTo(incoming.details, { opacity: 0, y: 14 * direction }, {
      opacity: 1, y: 0, duration: .35, ease: 'power2.out'
    }, .42)
    .fromTo(incoming.button, { yPercent: 132 * direction }, {
      yPercent: 0, duration: .49, ease: 'power3.out'
    }, .4)
    .fromTo(jobCurrent, { yPercent: 105 * direction }, {
      yPercent: 0, duration: .54, ease: 'power3.out'
    }, .17);
}

function jumpToJob(index, focus = false) {
  selectJob(index);
  if (jobScroll) {
    const top = Math.round(jobScroll.start + selectedJob * jobStep());
    if (pageScroll) pageScroll.scrollTo(top, { immediate: true, force: true });
    else window.scrollTo({ top, behavior: 'instant' });
  } else if (focus) {
    clearPageMomentum();
    document.querySelector('#jobs').scrollIntoView({ behavior: reducedMotion.matches ? 'instant' : 'smooth' });
  }
  if (focus) {
    const heading = slides[selectedJob].querySelector('h3');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}

function openJob(index) {
  if (location.hash !== '#jobs') history.pushState(null, '', '#jobs');
  jumpToJob(index, true);
}

stage.classList.add('is-carousel');
jobControls.hidden = false;
selectJob(0, false);

jobArrows.forEach((arrow) => arrow.addEventListener('click', () => {
  const direction = Number(arrow.dataset.jobMove);
  jumpToJob(selectedJob + direction);
  if (arrow.disabled) jobArrows[direction > 0 ? 0 : 1].focus({ preventScroll: true });
}));
document.querySelectorAll('[data-pick-job]').forEach((link) => {
  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openJob(Number(link.dataset.pickJob));
  });
});

let touchStart = null;
stage.addEventListener('touchstart', (event) => {
  const touch = event.changedTouches[0];
  touchStart = [touch.clientX, touch.clientY];
}, { passive: true });
stage.addEventListener('touchcancel', () => { touchStart = null; });
stage.addEventListener('touchend', (event) => {
  if (!touchStart || jobScroll) return;
  const touch = event.changedTouches[0];
  const x = touch.clientX - touchStart[0];
  const y = touch.clientY - touchStart[1];
  touchStart = null;
  if (Math.abs(x) > 46 && Math.abs(y) < Math.abs(x) * .65) jumpToJob(selectedJob + (x < 0 ? 1 : -1));
}, { passive: true });

const vacancyPanel = document.querySelector('#vacancy-catalog');
const vacancyForm = vacancyPanel.querySelector('.vacancy-filters');
const vacancyInput = document.querySelector('#vacancy-query');
const vacancyCity = document.querySelector('#vacancy-city');
const vacancySchedule = document.querySelector('#vacancy-schedule');
const vacancyResults = document.querySelector('#vacancy-results');
const vacancyCount = document.querySelector('#vacancy-count');
const vacancyReset = vacancyPanel.querySelector('.vacancy-reset');
const vacancyEmpty = vacancyPanel.querySelector('.vacancy-empty');
const vacancyCityLabel = vacancyCity.querySelector('span');
const vacancyScheduleLabel = vacancySchedule.querySelector('span');
const defaultVacancyCity = vacancyCityLabel.textContent;
const defaultVacancySchedule = vacancyScheduleLabel.textContent;
const vacancyCardTemplate = document.querySelector('#vacancy-card-template');
const vacancyPagination = vacancyPanel.querySelector('.vacancy-pagination');
const vacancyArrows = [...vacancyPagination.querySelectorAll('[data-vacancy-move]')];
const scheduleLabels = new Map([['full', 'Полный день'], ['shift', 'Сменный график']]);
const vacanciesPerPage = 8;
let vacancyPage = 0;
let vacancyMatches = [];
let selectedVacancyCity = '';
let selectedVacancySchedule = '';
let openVacancyField = null;
let vacancyCountTimer;

function vacancySearchText(value) {
  return value.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е');
}

function vacancyWords() {
  return vacancySearchText(vacancyInput.value).split(/\s+/).filter(Boolean);
}

const vacancyRecords = JSON.parse(document.querySelector('#vacancy-catalog-data').textContent)
  .flatMap(({ schedule, slide, title, city, institution, salary }) => {
    const job = Number.isInteger(slide) ? slides[slide] : null;
    if (job) {
      const copy = job.querySelector('.job-copy');
      title = copy.querySelector('h3').textContent.trim();
      city = copy.querySelector('.job-location').textContent.split('·')[0].trim();
      institution = copy.querySelector('p:not(.job-meta)')?.textContent.trim();
      salary = copy.querySelector('.job-pay').textContent.trim();
    }
    if (!title || !city || !salary) return [];
    const searchable = vacancySearchText(title).replace('медицинская сестра', 'медицинская сестра медсестра');
    return [{ schedule, title, city, institution, salary, searchable }];
  });

const cityTrack = document.querySelector('.places-track');
const citySlides = [...cityTrack.querySelectorAll('.place')];
const cityNames = citySlides.map((card) => card.dataset.vacancyDistrict);
const vacancyCities = [...cityNames].sort((a, b) => a.localeCompare(b, 'ru'));
const vacancySpecialties = [...new Map(vacancyRecords.map(({ title, searchable }) => [title, searchable]))]
  .sort(([titleA], [titleB]) => titleA.localeCompare(titleB, 'ru'));

function connectVacancyField(control, getChoices, choose, editable = false) {
  const field = control.closest('.vacancy-field');
  const list = document.getElementById(control.getAttribute('aria-controls'));
  let choices = [];
  let active = -1;

  function mark(index) {
    active = index;
    [...list.children].forEach((option, position) => option.setAttribute('aria-selected', String(position === active)));
    const option = list.children[active];
    if (option) {
      control.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    } else {
      control.removeAttribute('aria-activedescendant');
    }
  }

  function close() {
    list.hidden = true;
    control.setAttribute('aria-expanded', 'false');
    control.removeAttribute('aria-activedescendant');
    if (openVacancyField?.field === field) openVacancyField = null;
  }

  function open() {
    if (openVacancyField?.field !== field) openVacancyField?.close();
    openVacancyField = { field, close };
    choices = getChoices();
    list.replaceChildren(...choices.map(([, label], index) => {
      const option = document.createElement('li');
      option.id = `${list.id}-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.textContent = label;
      return option;
    }));
    if (!choices.length) {
      const empty = document.createElement('li');
      empty.setAttribute('role', 'option');
      empty.setAttribute('aria-disabled', 'true');
      empty.textContent = 'Специальность не найдена';
      list.append(empty);
    }
    list.hidden = false;
    list.scrollTop = 0;
    control.setAttribute('aria-expanded', 'true');
    mark(-1);
  }

  function select(index) {
    if (!choices[index]) return;
    choose(...choices[index]);
    close();
  }

  control.addEventListener('click', () => {
    if (editable && !list.hidden) return;
    if (list.hidden) {
      control.focus({ preventScroll: true });
      open();
    } else {
      close();
    }
  });
  if (editable) {
    control.addEventListener('focus', open);
    control.addEventListener('input', () => {
      open();
      filterVacancies();
    });
  }
  control.addEventListener('keydown', (event) => {
    const { key } = event;
    if (key === 'Escape' && !list.hidden) {
      event.preventDefault();
      close();
    } else if (key === 'Enter' && !list.hidden && active >= 0) {
      event.preventDefault();
      select(active);
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      if (list.hidden) open();
      if (choices.length) {
        const position = active < 0 && key === 'ArrowUp' ? choices.length - 1 : active + (key === 'ArrowDown' ? 1 : -1);
        mark(Math.max(0, Math.min(position, choices.length - 1)));
      }
    }
  });
  list.addEventListener('mousedown', (event) => event.preventDefault());
  list.addEventListener('click', (event) => {
    const option = event.target.closest('[role="option"]');
    if (option) select([...list.children].indexOf(option));
  });
}

function closeVacancyFieldOutside(event) {
  if (openVacancyField && !openVacancyField.field.contains(event.target)) openVacancyField.close();
}

document.addEventListener('pointerdown', closeVacancyFieldOutside);
document.addEventListener('focusin', closeVacancyFieldOutside);
connectVacancyField(vacancyInput, () => {
  const words = vacancyWords();
  return vacancySpecialties.filter(([, searchable]) => words.every((word) => searchable.includes(word)))
    .slice(0, 12).map(([title]) => [title, title]);
}, (title) => {
  vacancyInput.value = title;
  filterVacancies();
}, true);
connectVacancyField(vacancyCity, () => [['', defaultVacancyCity], ...vacancyCities.map((city) => [city, city])], (value, label) => {
  selectedVacancyCity = value;
  vacancyCityLabel.textContent = label;
  filterVacancies();
});
connectVacancyField(vacancySchedule, () => [['', defaultVacancySchedule], ...scheduleLabels], (value, label) => {
  selectedVacancySchedule = value;
  vacancyScheduleLabel.textContent = label;
  filterVacancies();
});

function createVacancyCard({ title, city, institution, schedule, salary }) {
  const card = vacancyCardTemplate.content.firstElementChild.cloneNode(true);
  card.querySelector('h3').textContent = title;
  card.querySelector('.vacancy-city').textContent = city;
  const optionalFields = { '.vacancy-institution': institution, '.vacancy-schedule': scheduleLabels.get(schedule), '.vacancy-salary': salary };
  Object.entries(optionalFields).forEach(([selector, value]) => {
    const field = card.querySelector(selector);
    if (value) field.textContent = value;
    else field.remove();
  });

  const action = document.createElement('a');
  action.className = 'pill button-secondary';
  action.href = '#step-apply';
  action.textContent = 'Как откликнуться';
  action.setAttribute('aria-label', `${action.textContent} — ${title}, ${city}`);
  card.append(action);
  return card;
}

function vacancyScrollEnd() {
  return vacancyResults.scrollWidth - vacancyResults.clientWidth;
}

function updateVacancyArrows() {
  const left = vacancyResults.scrollLeft;
  const remaining = vacancyScrollEnd() - left;
  const atStart = left < 2;
  const atEnd = remaining < 2;
  const fade = (distance) => String(1 - Math.min(1, Math.max(0, distance) / 24));
  vacancyResults.style.setProperty('--vacancy-edge-start', fade(left));
  vacancyResults.style.setProperty('--vacancy-edge-end', fade(remaining));
  const lastPage = (vacancyPage + 1) * vacanciesPerPage >= vacancyMatches.length;
  vacancyPagination.hidden = !vacancyMatches.length || (vacancyPage === 0 && lastPage && atStart && atEnd);
  vacancyArrows[0].disabled = atStart && vacancyPage === 0;
  vacancyArrows[1].disabled = atEnd && lastPage;
  const focused = vacancyArrows.indexOf(document.activeElement);
  if (focused >= 0 && vacancyArrows[focused].disabled && !vacancyArrows[1 - focused].disabled) {
    vacancyArrows[1 - focused].focus({ preventScroll: true });
  }
}

function updateVacancyCount() {
  const total = vacancyMatches.length;
  let message = 'По этому запросу вакансий нет';
  if (total) {
    const { left, right } = vacancyResults.getBoundingClientRect();
    const visible = [...vacancyResults.children].flatMap((card, index) => {
      const bounds = card.getBoundingClientRect();
      return bounds.left >= left - 2 && bounds.right <= right + 2 ? [index] : [];
    });
    const pageStart = vacancyPage * vacanciesPerPage + 1;
    const from = pageStart + (visible[0] ?? 0);
    const to = pageStart + (visible.at(-1) ?? 0);
    message = `Показано ${from === to ? from : `${from}–${to}`} из ${total}`;
  }
  if (vacancyCount.textContent !== message) vacancyCount.textContent = message;
}

function renderVacancies(fromEnd = false) {
  const start = vacancyPage * vacanciesPerPage;
  const records = vacancyMatches.slice(start, start + vacanciesPerPage);
  vacancyResults.replaceChildren(...records.map(createVacancyCard));
  vacancyResults.hidden = !records.length;
  vacancyResults.scrollTo({ left: fromEnd ? vacancyScrollEnd() : 0, behavior: 'instant' });
  vacancyEmpty.hidden = !!records.length;
  clearTimeout(vacancyCountTimer);
  updateVacancyCount();
  updateVacancyArrows();
}

function filterVacancies() {
  const words = vacancyWords();
  vacancyMatches = vacancyRecords.filter(({ city, schedule, searchable }) =>
    (!selectedVacancyCity || selectedVacancyCity === city) &&
    (!selectedVacancySchedule || selectedVacancySchedule === schedule) &&
    words.every((word) => searchable.includes(word))
  );
  vacancyReset.hidden = !(words.length || selectedVacancyCity || selectedVacancySchedule);
  vacancyPage = 0;
  renderVacancies();
}

function moveVacancies(direction) {
  const current = vacancyResults.scrollLeft;
  const end = vacancyScrollEnd();
  if ((direction > 0 && current >= end - 2) || (direction < 0 && current < 2)) {
    const page = vacancyPage + direction;
    if (page < 0 || page * vacanciesPerPage >= vacancyMatches.length) return;
    vacancyPage = page;
    renderVacancies(direction < 0);
    return;
  }
  const cards = [...vacancyResults.children];
  const positions = cards.map((card) => card.offsetLeft - cards[0].offsetLeft);
  const position = direction > 0
    ? positions.find((left) => left > current + 2) ?? end
    : positions.findLast((left) => left < current - 2) ?? 0;
  vacancyResults.scrollTo({ left: position, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
}

vacancyForm.addEventListener('submit', (event) => {
  event.preventDefault();
  openVacancyField?.close();
  filterVacancies();
  clearPageMomentum();
  vacancyCount.focus({ preventScroll: true });
  vacancyCount.scrollIntoView({ block: 'nearest', behavior: 'instant' });
});
function resetVacancyFilters(city = '') {
  vacancyInput.value = '';
  selectedVacancyCity = city;
  selectedVacancySchedule = '';
  vacancyCityLabel.textContent = city || defaultVacancyCity;
  vacancyScheduleLabel.textContent = defaultVacancySchedule;
  filterVacancies();
}

vacancyReset.addEventListener('click', () => {
  resetVacancyFilters();
  vacancyCount.focus({ preventScroll: true });
});
cityTrack.addEventListener('click', (event) => {
  const link = event.target.closest('[data-vacancy-district]');
  if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  resetVacancyFilters(link.dataset.vacancyDistrict);
  vacancyCount.focus({ preventScroll: true });
});
vacancyArrows.forEach((button) => button.addEventListener('click', () => moveVacancies(Number(button.dataset.vacancyMove))));
vacancyResults.addEventListener('scroll', () => {
  updateVacancyArrows();
  clearTimeout(vacancyCountTimer);
  vacancyCountTimer = setTimeout(updateVacancyCount, 140);
}, { passive: true });
new ResizeObserver(() => {
  updateVacancyArrows();
  updateVacancyCount();
}).observe(vacancyResults);
filterVacancies();

const cityArrows = [...document.querySelectorAll('[data-city-move]')];
let activeCity = 0;
let cityOffsets = [];
let cityFrame = 0;
let cityDrag = null;
let suppressCityClick = false;

function refreshCities() {
  cityFrame = 0;
  const left = cityTrack.scrollLeft;
  const distance = (offset) => Math.abs(offset - left);
  const step = cityOffsets[1] || 1;
  const nearest = cityOffsets.reduce((best, offset, index) => distance(offset) < distance(cityOffsets[best]) ? index : best, 0);
  citySlides.forEach((city, index) => {
    const relative = Math.max(-1, Math.min(1, (cityOffsets[index] - left) / step));
    const depth = Math.abs(relative);
    city.style.setProperty('--city-angle', `${-relative * 19}deg`);
    city.style.setProperty('--city-scale', 1 - depth * .14);
    city.style.setProperty('--city-opacity', 1 - depth * .32);
  });
  cityTrack.style.setProperty('--city-edge-opacity', 1 - Math.min(1, distance(cityOffsets[nearest]) / 60));

  if (nearest !== activeCity) {
    citySlides[activeCity].removeAttribute('aria-current');
    citySlides[nearest].setAttribute('aria-current', 'true');
    activeCity = nearest;
  }
  const focused = cityArrows.indexOf(document.activeElement);
  cityArrows[0].disabled = left <= 2;
  cityArrows[1].disabled = left >= cityOffsets.at(-1) - 2;
  if (focused >= 0 && cityArrows[focused].disabled) cityArrows[1 - focused].focus({ preventScroll: true });
}

function moveCity(index) {
  const target = Math.max(0, Math.min(index, citySlides.length - 1));
  cityTrack.scrollTo({
    left: cityOffsets[target],
    behavior: reducedMotion.matches ? 'auto' : 'smooth'
  });
}

function measureCities() {
  const origin = citySlides[0].offsetLeft;
  cityOffsets = citySlides.map((city) => city.offsetLeft - origin);
  refreshCities();
}

function endCityDrag(event) {
  if (cityDrag?.id !== event.pointerId) return;
  const drag = cityDrag;
  cityDrag = null;
  if (!drag.moved) return;
  refreshCities();
  const change = cityTrack.scrollLeft - drag.left;
  const next = activeCity === drag.index && Math.abs(change) > 65 ? activeCity + Math.sign(change) : activeCity;
  cityTrack.classList.remove('is-dragging');
  moveCity(next);
}

cityArrows.forEach((arrow) => arrow.addEventListener('click', () => {
  moveCity(activeCity + Number(arrow.dataset.cityMove));
}));
cityTrack.addEventListener('keydown', (event) => {
  if (event.target !== cityTrack) return;
  const destinations = { ArrowLeft: activeCity - 1, ArrowRight: activeCity + 1, Home: 0, End: citySlides.length - 1 };
  if (!Object.hasOwn(destinations, event.key)) return;
  event.preventDefault();
  moveCity(destinations[event.key]);
});
cityTrack.addEventListener('scroll', () => {
  if (!cityFrame) cityFrame = requestAnimationFrame(refreshCities);
}, { passive: true });
cityTrack.addEventListener('pointerdown', (event) => {
  suppressCityClick = false;
  if (event.pointerType !== 'mouse' || event.button !== 0) return;
  cityDrag = { id: event.pointerId, x: event.clientX, left: cityTrack.scrollLeft, index: activeCity, moved: false };
});
cityTrack.addEventListener('pointermove', (event) => {
  if (cityDrag?.id !== event.pointerId || event.buttons !== 1) return;
  const delta = event.clientX - cityDrag.x;
  if (!cityDrag.moved) {
    if (Math.abs(delta) < 7) return;
    cityDrag.moved = suppressCityClick = true;
    cityTrack.classList.add('is-dragging');
    cityTrack.setPointerCapture(event.pointerId);
  }
  cityTrack.scrollLeft = cityDrag.left - delta;
});
cityTrack.addEventListener('dragstart', (event) => event.preventDefault());
cityTrack.addEventListener('lostpointercapture', endCityDrag);
window.addEventListener('pointerup', endCityDrag);
window.addEventListener('pointercancel', endCityDrag);
cityTrack.addEventListener('click', (event) => {
  if (!suppressCityClick || event.detail === 0) return;
  suppressCityClick = false;
  event.preventDefault();
  event.stopPropagation();
}, true);
new ResizeObserver(measureCities).observe(cityTrack);
measureCities();

const citySearch = document.querySelector('.city-search');
const cityQuery = citySearch.querySelector('input');
const cityResults = citySearch.querySelector('#city-results');
const cityPanel = citySearch.querySelector('.city-search-panel');
const cityStatus = citySearch.querySelector('.city-no-results');
let cityMatches = [];
let cityOption = -1;

function markCityOption(index) {
  cityOption = index;
  [...cityResults.children].forEach((option, position) => option.setAttribute('aria-selected', String(position === index)));
  const option = cityResults.children[index];
  if (option) {
    cityQuery.setAttribute('aria-activedescendant', option.id);
    const list = cityResults.getBoundingClientRect();
    const item = option.getBoundingClientRect();
    if (item.bottom > list.bottom) cityResults.scrollTop += item.bottom - list.bottom;
    if (item.top < list.top) cityResults.scrollTop += item.top - list.top;
  } else cityQuery.removeAttribute('aria-activedescendant');
}

function showCityResults() {
  const query = cityQuery.value.trim().toLocaleLowerCase('ru');
  cityMatches = cityNames.map((name, index) => ({ name, index }))
    .filter(({ name }) => name.toLocaleLowerCase('ru').includes(query));
  cityResults.replaceChildren(...cityMatches.map(({ name, index }) => {
    const option = document.createElement('li');
    option.id = `city-option-${index}`;
    option.dataset.cityIndex = index;
    option.setAttribute('role', 'option');
    option.textContent = name;
    return option;
  }));
  markCityOption(-1);
  cityPanel.hidden = false;
  cityResults.scrollTop = 0;
  cityQuery.setAttribute('aria-expanded', 'true');
  cityStatus.textContent = cityMatches.length ? '' : 'Район не найден';
}

function hideCityResults() {
  cityPanel.hidden = true;
  cityQuery.setAttribute('aria-expanded', 'false');
  markCityOption(-1);
}

function chooseCity(index) {
  cityQuery.value = cityNames[index];
  cityQuery.select();
  hideCityResults();
  moveCity(index);
}

citySearch.hidden = false;
cityQuery.addEventListener('focus', showCityResults);
cityQuery.addEventListener('click', () => {
  if (cityPanel.hidden) showCityResults();
});
cityQuery.addEventListener('input', showCityResults);
cityQuery.addEventListener('blur', hideCityResults);
cityQuery.addEventListener('keydown', (event) => {
  const { key } = event;
  if (key === 'Escape' && !cityPanel.hidden) {
    event.preventDefault();
    hideCityResults();
  } else if (key === 'Enter' && !cityPanel.hidden && cityMatches.length) {
    event.preventDefault();
    chooseCity(cityMatches[Math.max(0, cityOption)].index);
  } else if (key === 'ArrowDown' || key === 'ArrowUp') {
    event.preventDefault();
    if (cityPanel.hidden) showCityResults();
    const next = key === 'ArrowDown' ? cityOption + 1 : cityOption < 0 ? cityMatches.length - 1 : cityOption - 1;
    markCityOption(Math.max(-1, Math.min(cityMatches.length - 1, next)));
  }
});
cityResults.addEventListener('pointerdown', (event) => event.preventDefault());
cityResults.addEventListener('click', (event) => {
  const option = event.target.closest('[data-city-index]');
  if (option) chooseCity(Number(option.dataset.cityIndex));
});

function followCards(navSelector) {
  const nav = document.querySelector(navSelector);
  const links = [...nav.querySelectorAll('a[href^="#"]')];
  const cards = links.map((link) => document.querySelector(link.hash));
  let current = -1;
  let waitForFrame = false;

  function update() {
    waitForFrame = false;
    const readingLine = navSelector === '.support-nav' ? innerHeight * .4 : Math.min(200, innerHeight * .34);
    let index = 0;
    cards.forEach((card, position) => {
      if (card.getBoundingClientRect().top <= readingLine) index = position;
    });
    if (index === current) return;
    current = index;
    links.forEach((link, position) => {
      if (position === current) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
    if (mobile.matches && nav.scrollWidth > nav.clientWidth) {
      const link = links[current];
      const viewport = nav.getBoundingClientRect();
      const rect = link.getBoundingClientRect();
      if (rect.left < viewport.left + 10 || rect.right > viewport.right - 10) {
        nav.scrollTo({ left: nav.scrollLeft + rect.left - viewport.left - 19, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
      }
    }
  }

  function schedule() {
    if (waitForFrame) return;
    waitForFrame = true;
    window.requestAnimationFrame(update);
  }

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  document.fonts.ready.then(schedule);
  schedule();
}

followCards('.support-nav');
followCards('.step-nav');

if (motion && scrollTrigger) {
  const contexts = motion.matchMedia();

  contexts.add('(prefers-reduced-motion: no-preference)', () => {
    const hero = document.querySelector('.hero');
    const heroArt = hero.querySelector('.hero-art');

    motion.timeline({ defaults: { ease: 'power3.out' } })
      .from('.hero-mask > span', { yPercent: 102, duration: 1.1, stagger: .12 })
      .from('.hero-description, .hero-cta, .hero-notes', { opacity: 0, y: 17, duration: .7, stagger: .08 }, '-=.69');

    motion.to(heroArt, {
      yPercent: -8, scale: 1.075, rotate: -5, ease: 'none',
      scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom center', scrub: .3 }
    });

    document.querySelectorAll('[data-reveal]').forEach((element) => {
      motion.from(element, {
        y: 48, opacity: 0, ease: 'power3.out', duration: .82, clearProps: 'opacity,transform',
        scrollTrigger: { trigger: element, start: 'clamp(top 91%)', once: true }
      });
    });

    const paragraph = document.querySelector('[data-ink]');
    const source = paragraph.textContent;
    paragraph.replaceChildren(...source.trim().split(/(\s+)/).map((token) => {
      if (!token.trim()) return document.createTextNode(token);
      const word = document.createElement('span');
      word.className = 'ink-word';
      word.textContent = token;
      return word;
    }));
    motion.from(paragraph.querySelectorAll('span'), {
      opacity: .3, stagger: .06, ease: 'none',
      scrollTrigger: { trigger: paragraph, start: 'top 87%', end: 'bottom 54%', scrub: .28 }
    });

    const totals = [...document.querySelectorAll('[data-count]')];
    const rolls = [];
    const counterTrigger = scrollTrigger.create({
      trigger: '.metrics',
      start: 'top 82%',
      once: true,
      onEnter: () => {
        totals.forEach((total, index) => {
          const target = total.dataset.count.replace('.', ',');
          const strips = [];
          const digits = [...target].map((character) => {
            if (!/[0-9]/.test(character)) return document.createTextNode(character);
            const viewport = document.createElement('span');
            viewport.className = 'counter-digit';
            viewport.setAttribute('aria-hidden', 'true');
            const strip = document.createElement('span');
            strip.className = 'counter-strip';
            for (let digit = 0; digit < 10; digit += 1) {
              const row = document.createElement('span');
              row.textContent = String(digit);
              strip.append(row);
            }
            viewport.append(strip);
            strips.push({ strip, value: Number(character) });
            return viewport;
          });
          total.replaceChildren(...digits);
          const roll = motion.timeline({ onComplete: () => { total.textContent = target; } });
          rolls.push(roll);
          strips.forEach(({ strip, value }, position) => {
            roll.to(strip, { yPercent: -value * 10, duration: 1.02, ease: 'power3.out' }, index * .09 + position * .045);
          });
        });
      }
    });

    return () => {
      counterTrigger.kill();
      rolls.forEach((roll) => roll.kill());
      paragraph.textContent = source;
      totals.forEach((total) => {
        total.textContent = total.dataset.count.replace('.', ',');
      });
    };
  });

  contexts.add('(min-width: 841px) and (min-height: 630px) and (prefers-reduced-motion: no-preference)', () => {
    const getDistance = () => jobStep() * (slides.length - 1);
    const resizeTrack = () => track.style.setProperty('--job-track-height', (stage.offsetHeight + getDistance() + 20) + 'px');
    resizeTrack();
    track.classList.add('is-scroll');

    function updateJobs(trigger, animate) {
      const position = trigger.progress * (trigger.end - trigger.start) / jobStep();
      selectJob(Math.round(position), animate);
    }

    jobScroll = scrollTrigger.create({
      trigger: track,
      start: () => 'top top+=' + Math.round(parseFloat(getComputedStyle(stage).top)),
      end: () => '+=' + getDistance(),
      onRefreshInit: resizeTrack,
      onUpdate: (trigger) => updateJobs(trigger, true),
      onRefresh: (trigger) => updateJobs(trigger, false)
    });

    return () => {
      jobScroll?.kill();
      jobScroll = null;
      track.classList.remove('is-scroll');
      track.style.removeProperty('--job-track-height');
      jobTransition?.progress(1);
    };
  });

  document.fonts.ready.then(() => scrollTrigger.refresh());
  window.addEventListener('load', () => scrollTrigger.refresh(), { once: true });
}
