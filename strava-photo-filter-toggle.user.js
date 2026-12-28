// ==UserScript==
// @name         Strava Feed Filters
// @namespace    https://github.com/rrokot/strava-hide-posts-without-photos
// @version      5.55.0
// @description  Hide virtual rides, posts without photos and chosen activity types in your Strava feed.
// @author       https://www.strava.com/athletes/5931245
// @homepageURL  https://github.com/rrokot/strava-feed-filters
// @license      MIT
// @match        https://www.strava.com/dashboard*
// @grant        none
// @run-at       document-idle
// @icon         https://raw.githubusercontent.com/rrokot/strava-feed-filters/main/extension/icon-64.png
// @updateURL    https://raw.githubusercontent.com/rrokot/strava-feed-filters/main/strava-photo-filter-toggle.meta.js
// @downloadURL  https://raw.githubusercontent.com/rrokot/strava-feed-filters/main/strava-photo-filter-toggle.user.js
// ==/UserScript==

(function() {
    'use strict';

    const { athleteIdPreload, initialI18nStore, initialLanguage } = window.__NEXT_DATA__.props;
    const MY_ATHLETE_HREF = `/athletes/${athleteIdPreload}`;
    const STRAVA_ACTIVITY_TYPE_LABELS = initialI18nStore[initialLanguage].views.activity_types;

    const FEED_ENTRY_SELECTOR = '.feature-feed [data-testid="web-feed-entry"]';
    const KUDOS_BUTTON_SELECTOR = '.feature-feed [data-testid="kudos_button"]';
    const UNFILLED_KUDOS_SELECTOR = 'svg[data-testid="unfilled_kudos"]';
    const OWNER_LINK_SELECTOR = '[data-testid="owners-name"], [data-testid="owner-avatar"]';
    const MEDIA_SELECTOR = '[data-testid="photo"], [data-testid="video"]';
    const STRAVA_GENERATED_IMAGE_SELECTOR = 'img[src*="//sport-image.strava.com/"]';
    const GIFT_PROMO_ICON_SELECTOR = 'a[href*="/gift"] img';
    const ACTIVITY_TYPE_TITLE_SELECTOR = 'svg[data-testid="activity-icon"] title';
    const ACTIVITY_TYPE_TITLE_PREFIX = 'strava.activities.types_v2.';
    const VIRTUAL_ACTIVITY_TYPE_PREFIX = `${ACTIVITY_TYPE_TITLE_PREFIX}virtual`;
    const FEED_SOURCE_INPUT_ID = 'feedFilter';

    const STYLE_ELEMENT_ID = 'strava-feed-filter-styles';
    const CONTROLS_ID = 'strava-feed-filter-controls';
    const FEED_SOURCES_ID = 'strava-feed-filter-sources';
    const FEED_TABS_ID = 'strava-feed-filter-tabs';
    const FEED_DROPDOWN_BUTTON_ID = 'strava-feed-filter-dropdown-button';
    const FILTER_BUTTONS_ID = 'strava-feed-filter-toggles';
    const ACTIVITY_TYPE_MENU_ID = 'strava-feed-filter-type-menu';
    const ACTIVITY_TYPE_STORAGE_KEY = 'stravaHiddenActivityTypes';
    const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

    const FOLLOWING_FEED = 'following';
    const MY_ACTIVITY_FEED = 'my_activity';
    const FEED_TABS = new Map([
        [FOLLOWING_FEED, createElement('a', { href: '/dashboard', textContent: 'Following' })],
        [MY_ACTIVITY_FEED, createElement('a', { href: `/dashboard?feed_type=${MY_ACTIVITY_FEED}`, textContent: 'My Activity' })]
    ]);

    const hiddenActivityTypes = new Set(JSON.parse(localStorage.getItem(ACTIVITY_TYPE_STORAGE_KEY) ?? '[]'));
    const knownActivityTypes = new Set(hiddenActivityTypes);

    const activityTypeFilter = {
        id: 'activity-type',
        get enabled() {
            return hiddenActivityTypes.size > 0;
        },
        hidesEntry: hasOnlyHiddenActivityTypes,
        button: createButton({ title: 'Filter by activity type' }, createFunnelIcon())
    };
    const FEED_FILTERS = [
        createToggleFilter({
            id: 'media',
            title: 'Hide posts without photos or videos',
            icon: createCameraIcon(),
            storageKey: 'stravaPhotoFilterEnabled',
            enabledByDefault: true,
            hidesEntry: entry => !hasUploadedMedia(entry)
        }),
        createToggleFilter({
            id: 'virtual',
            title: 'Hide virtual activities',
            icon: createTextIcon('VR'),
            storageKey: 'stravaVirtualFilterEnabled',
            hidesEntry: isVirtualActivity
        }),
        activityTypeFilter,
        createToggleFilter({
            id: 'kudos',
            title: 'Show posts I have not liked yet',
            icon: createFilledKudosIcon(),
            storageKey: 'stravaUnlikedFilterEnabled',
            disabledOnMyActivityFeed: true,
            hidesEntry: entry => !entry.querySelector(UNFILLED_KUDOS_SELECTOR)
        }),
        createToggleFilter({
            id: 'mine',
            title: 'Hide my own posts',
            icon: createTextIcon('ME'),
            storageKey: 'stravaMineFilterEnabled',
            disabledOnMyActivityFeed: true,
            hidesEntry: isMyPost
        })
    ];

    const activityTypeMenu = createElement('div', { id: ACTIVITY_TYPE_MENU_ID, popover: 'auto' });
    const feedDropdown = createElement('div');
    const controls = createElement('div', { id: CONTROLS_ID },
        createElement('div', { id: FEED_SOURCES_ID },
            createElement('div', { id: FEED_TABS_ID }, ...FEED_TABS.values()),
            createFeedDropdownButton(),
            feedDropdown
        ),
        createElement('div', { id: FILTER_BUTTONS_ID }, ...FEED_FILTERS.map(filter => filter.button)),
        activityTypeMenu
    );

    function hiddenEntryAttribute(filter) {
        return `data-strava-hidden-by-${filter.id}`;
    }

    function activeFilterBodyClass(filter) {
        return `strava-filter-active-${filter.id}`;
    }

    function installStyles() {
        const hiddenEntriesSelector = FEED_FILTERS
            .map(filter => `body.${activeFilterBodyClass(filter)} ${FEED_ENTRY_SELECTOR}[${hiddenEntryAttribute(filter)}]`)
            .join(', ');

        const textContent = `
            ${hiddenEntriesSelector}, ${GIFT_PROMO_ICON_SELECTOR} {
                display: none !important;
            }

            #${CONTROLS_ID} {
                display: flex;
                align-items: center;
                gap: 32px;
                width: max-content;
                max-width: 100%;

                button:focus:not(:focus-visible) {
                    outline: none;
                }
            }

            #${FEED_SOURCES_ID}, #${FEED_TABS_ID}, #${FILTER_BUTTONS_ID} {
                display: flex;
                flex-shrink: 0;
                align-items: center;
            }

            #${FEED_SOURCES_ID} {
                gap: 6px;
            }

            #${FEED_TABS_ID} {
                gap: 8px;

                a {
                    border-bottom: 2px solid transparent;
                    color: var(--color-extendedneutraln2);
                    font-weight: 400;
                    text-decoration: none;

                    &[aria-current="page"] {
                        border-color: var(--color-coreo3);
                        color: var(--color-coreasphalt);
                        font-weight: 700;
                        pointer-events: none;
                    }
                }
            }

            #${FEED_DROPDOWN_BUTTON_ID} {
                flex-shrink: 0;
                padding: 2px 4px;
                border: none;
                line-height: 0;

                &[aria-expanded="false"] + div {
                    display: none;
                }
            }

            #${FILTER_BUTTONS_ID} {
                gap: 5px;

                button {
                    position: relative;
                    width: 28px;
                    height: 28px;
                    padding: 4px;
                    border: none;
                    color: var(--color-extendedneutraln4);
                    line-height: 1;

                    &[aria-pressed="true"] {
                        color: var(--color-coreo3);
                    }

                    &:not([data-hidden-count="0"])::after {
                        content: attr(data-hidden-count);
                        position: absolute;
                        top: 0;
                        right: 0;
                        color: var(--color-coreasphalt);
                        font-size: 10px;
                        font-weight: 700;
                        line-height: 1;
                    }
                }
            }

            #${ACTIVITY_TYPE_MENU_ID} {
                position-anchor: auto;
                inset: anchor(bottom) anchor(right) auto auto;
                min-width: 190px;
                margin: 6px 0 0;
                padding: 0;
                border: 1px solid var(--color-extendedneutraln5);
                border-radius: var(--border-radius-sm);
                background: var(--color-corewhite);
                box-shadow: 0 6px 10px rgb(0 0 0 / 5%);
                color: var(--color-extendedneutraln1);
                font-size: 12px;
                white-space: nowrap;

                .type-menu-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 16px;
                    padding: 8px 12px 4px;

                    strong {
                        font-size: 13px;
                    }

                    button {
                        padding: 0;
                        border: 0;
                        background: none;
                        color: var(--color-coreo3);
                        cursor: pointer;
                        font: inherit;
                    }
                }

                &:not(:has(input:not(:checked))) .type-menu-header button {
                    display: none;
                }

                .type-menu-empty {
                    padding: 4px 12px 11px;
                    color: var(--color-extendedneutraln3);
                }

                .type-menu-options {
                    column-gap: 12px;
                    padding: 0 6px 6px;

                    &:has(:nth-child(13)) {
                        column-count: 2;
                    }

                    &:has(:nth-child(25)) {
                        column-count: 3;
                    }
                }

                label {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    padding: 2px 6px;
                    cursor: pointer;
                    font-size: 12px;
                    line-height: 16px;
                }

                input {
                    flex-shrink: 0;
                    width: 13px;
                    height: 13px;
                    margin: 0;
                }
            }
        `;
        document.head.append(createElement('style', { id: STYLE_ELEMENT_ID, textContent }));
    }

    function createElement(tagName, properties, ...children) {
        const element = Object.assign(document.createElement(tagName), properties);
        element.append(...children);
        return element;
    }

    function createButton(properties, icon) {
        return createElement('button', { type: 'button', ...properties }, icon);
    }

    function createToggleFilter({ title, icon, enabledByDefault = false, ...definition }) {
        const filter = {
            ...definition,
            enabled: (localStorage.getItem(definition.storageKey) ?? String(enabledByDefault)) === 'true',
            button: createButton({ title, onclick: () => toggleFilter(filter) }, icon)
        };
        return filter;
    }

    function createFeedDropdownButton() {
        return createButton({
            id: FEED_DROPDOWN_BUTTON_ID,
            title: 'Show more feed sources',
            ariaExpanded: 'false',
            onclick: ({ currentTarget }) => {
                currentTarget.ariaExpanded = String(currentTarget.ariaExpanded === 'false');
            }
        }, createChevronDownIcon());
    }

    function createIcon(viewBox, shapeName, shapeAttributes, ...shapeContent) {
        const icon = createSvgElement('svg', { viewBox, width: 16, height: 16, fill: 'currentColor' });
        icon.append(createSvgElement(shapeName, shapeAttributes, ...shapeContent));
        return icon;
    }

    function createSvgElement(tagName, attributes, ...children) {
        const element = document.createElementNS(SVG_NAMESPACE, tagName);
        for (const [name, value] of Object.entries(attributes)) {
            element.setAttribute(name, value);
        }
        element.append(...children);
        return element;
    }

    function createTextIcon(text) {
        return createIcon('0 0 16 16', 'text', {
            x: 8,
            y: 12,
            'text-anchor': 'middle',
            'font-size': 11,
            'font-weight': 800,
            'font-family': 'Arial, sans-serif'
        }, text);
    }

    function createCameraIcon() {
        return createIcon('0 0 24 24', 'path', {
            d: 'M12 5c-3.86 0-7 3.14-7 7s3.14 7 7 7 7-3.14 7-7-3.14-7-7-7zm0-2c1.1 0 2 .9 2 2h3.17C18.6 5 19 5.4 19 5.83V7h1c1.1 0 2 .9 2 2v9c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V9c0-1.1.9-2 2-2h1V5.83C5 5.4 5.4 5 5.83 5H9c0-1.1.9-2 2-2zm0 5c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zm0 2c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3z'
        });
    }

    function createFilledKudosIcon() {
        return createIcon('0 0 16 16', 'path', {
            d: 'M14.625 10.96V9.5l.275-.338A1.94 1.94 0 0013.394 6H8.6l.496-4.055A1.735 1.735 0 007.374 0a.578.578 0 00-.527.34l-2.5 5.556a.667.667 0 01-.184.24L1.243 8.55A.667.667 0 001 9.064v3.603C1 13.403 1.597 14 2.333 14h1.468l1.163.776c.219.146.477.224.74.224h6.171A2.125 2.125 0 0014 12.875v-.395l.112-.13c.331-.387.513-.88.513-1.39z'
        });
    }

    function createChevronDownIcon() {
        return createIcon('0 0 16 16', 'path', {
            d: 'M14.384 5.5L8.796 11.09c-.44.44-1.152.44-1.591 0L1.616 5.5l.884-.884 5.5 5.5 5.5-5.5z'
        });
    }

    function createFunnelIcon() {
        return createIcon('0 0 16 16', 'path', {
            d: 'M1.5 2h13L9.75 7.35v4.4l-3.5 2.25V7.35L1.5 2zm2.22 1.25L7.5 7.51v4.2l1-.64V7.51l3.78-4.26H3.72z'
        });
    }

    function getCurrentFeed() {
        return new URLSearchParams(window.location.search).get('feed_type') ?? FOLLOWING_FEED;
    }

    function hasUploadedMedia(entry) {
        return entry.querySelectorAll(MEDIA_SELECTOR).values()
            .some(media => !media.querySelector(STRAVA_GENERATED_IMAGE_SELECTOR));
    }

    function isVirtualActivity(entry) {
        const typeTitles = entry.querySelectorAll(ACTIVITY_TYPE_TITLE_SELECTOR);
        return typeTitles.length > 0
            && typeTitles.values().every(title => title.textContent.startsWith(VIRTUAL_ACTIVITY_TYPE_PREFIX));
    }

    function isMyPost(entry) {
        return entry.querySelector(OWNER_LINK_SELECTOR)?.getAttribute('href') === MY_ATHLETE_HREF;
    }

    function hasOnlyHiddenActivityTypes(entry) {
        const types = getActivityTypes(entry);
        return types.size > 0 && types.isSubsetOf(hiddenActivityTypes);
    }

    function getActivityTypes(entry) {
        return new Set(entry.querySelectorAll(ACTIVITY_TYPE_TITLE_SELECTOR).values()
            .map(title => STRAVA_ACTIVITY_TYPE_LABELS[title.textContent.slice(ACTIVITY_TYPE_TITLE_PREFIX.length)])
            .filter(Boolean));
    }

    function toggleFilter(filter) {
        filter.enabled = !filter.enabled;
        syncControls();
        localStorage.setItem(filter.storageKey, String(filter.enabled));
    }

    function applyHiddenActivityTypes() {
        refreshEntries(document.querySelectorAll(FEED_ENTRY_SELECTOR));
        localStorage.setItem(ACTIVITY_TYPE_STORAGE_KEY, JSON.stringify([...hiddenActivityTypes]));
    }

    function setActivityTypeVisible(type, visible) {
        if (visible) {
            hiddenActivityTypes.delete(type);
        } else {
            hiddenActivityTypes.add(type);
        }
        applyHiddenActivityTypes();
    }

    function showAllActivityTypes() {
        hiddenActivityTypes.clear();
        renderActivityTypeMenu();
        applyHiddenActivityTypes();
    }

    function renderActivityTypeMenu() {
        activityTypeMenu.replaceChildren(
            createElement('div', { className: 'type-menu-header' },
                createElement('strong', { textContent: 'Activity types' }),
                createElement('button', { type: 'button', textContent: 'Show all', onclick: showAllActivityTypes })
            ),
            knownActivityTypes.size > 0
                ? createActivityTypeOptions()
                : createElement('div', { className: 'type-menu-empty', textContent: 'Types will appear as activities load.' })
        );
    }

    function createActivityTypeOptions() {
        const types = [...knownActivityTypes].sort((left, right) => left.localeCompare(right));
        return createElement('div', { className: 'type-menu-options' }, ...types.map(createActivityTypeOption));
    }

    function createActivityTypeOption(type) {
        return createElement('label', {},
            createElement('input', {
                type: 'checkbox',
                checked: !hiddenActivityTypes.has(type),
                onchange: ({ target }) => setActivityTypeVisible(type, target.checked)
            }),
            type
        );
    }

    function rememberActivityTypes(entries) {
        const newTypes = new Set(entries.flatMap(entry => [...getActivityTypes(entry)])).difference(knownActivityTypes);
        if (newTypes.size > 0) {
            newTypes.forEach(type => knownActivityTypes.add(type));
            renderActivityTypeMenu();
        }
    }

    function refreshEntries(entries) {
        rememberActivityTypes([...entries]);
        for (const filter of FEED_FILTERS) {
            for (const entry of entries) {
                entry.toggleAttribute(hiddenEntryAttribute(filter), filter.hidesEntry(entry));
            }
        }
        syncControls();
        copyStravaButtonClass();
    }

    function countMatchingEntries(filter) {
        return document.querySelectorAll(`[${hiddenEntryAttribute(filter)}]`).length;
    }

    function syncControls() {
        const currentFeed = getCurrentFeed();
        for (const [feed, tab] of FEED_TABS) {
            tab.ariaCurrent = feed === currentFeed ? 'page' : null;
        }
        for (const filter of FEED_FILTERS) {
            const active = filter.enabled && !(filter.disabledOnMyActivityFeed && currentFeed === MY_ACTIVITY_FEED);
            document.body.classList.toggle(activeFilterBodyClass(filter), active);
            filter.button.ariaPressed = String(filter.enabled);
            filter.button.dataset.hiddenCount = active ? countMatchingEntries(filter) : 0;
        }
    }

    function copyStravaButtonClass() {
        const kudosButton = document.querySelector(KUDOS_BUTTON_SELECTOR);
        if (kudosButton) {
            for (const button of controls.querySelectorAll(':scope > div > button')) {
                button.className = kudosButton.className;
            }
        }
    }

    function mountControls() {
        const feedSourceForm = document.getElementById(FEED_SOURCE_INPUT_ID)?.closest('form');
        if (feedSourceForm && !controls.contains(feedSourceForm)) {
            feedSourceForm.replaceWith(controls);
            feedDropdown.replaceChildren(feedSourceForm);
        }
    }

    function findEntriesChangedBy({ target, addedNodes }) {
        const addedElements = [...addedNodes].filter(node => node instanceof Element);
        return [
            target.closest(FEED_ENTRY_SELECTOR),
            ...addedElements.filter(element => element.matches(FEED_ENTRY_SELECTOR)),
            ...addedElements.flatMap(element => [...element.querySelectorAll(FEED_ENTRY_SELECTOR)])
        ].filter(Boolean);
    }

    function handlePageChanges(mutations) {
        mountControls();
        refreshEntries(new Set(mutations.flatMap(findEntriesChangedBy)));
    }

    function isAnotherCopyAlreadyRunning() {
        return document.getElementById(STYLE_ELEMENT_ID) !== null;
    }

    function initialize() {
        activityTypeFilter.button.popoverTargetElement = activityTypeMenu;
        installStyles();
        renderActivityTypeMenu();
        mountControls();
        refreshEntries(document.querySelectorAll(FEED_ENTRY_SELECTOR));
        new MutationObserver(handlePageChanges).observe(document.body, { childList: true, subtree: true });
        navigation.addEventListener('currententrychange', syncControls);
    }

    if (!isAnotherCopyAlreadyRunning()) {
        initialize();
    }
})();
