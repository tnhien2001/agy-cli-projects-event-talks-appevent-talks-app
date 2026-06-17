/**
 * BigQuery Release Notes Hub - Frontend JS logic
 * Handles fetching, parsing, caching, text search, category filtering, stats,
 * and the Twitter share composer drawer.
 */

// Application State
const state = {
    allReleases: [],
    filteredReleases: [],
    selectedItem: null,
    activeCategory: 'All',
    searchQuery: '',
    lastFetched: null
};

// DOM Elements
const elements = {
    refreshBtn: document.getElementById('refresh-btn'),
    refreshIcon: document.getElementById('refresh-icon'),
    lastUpdatedTime: document.getElementById('last-updated-time'),
    searchInput: document.getElementById('search-input'),
    clearSearchBtn: document.getElementById('clear-search'),
    categoryTabs: document.getElementById('category-tabs'),
    timeline: document.getElementById('timeline'),
    loadingState: document.getElementById('loading-state'),
    emptyState: document.getElementById('empty-state'),
    errorState: document.getElementById('error-state'),
    retryBtn: document.getElementById('retry-btn'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    
    // Stats elements
    statTotal: document.getElementById('stat-total'),
    statFeatures: document.getElementById('stat-features'),
    statIssues: document.getElementById('stat-issues'),
    statRecent: document.getElementById('stat-recent'),
    
    // Category counter badges
    countAll: document.getElementById('count-all'),
    countFeature: document.getElementById('count-feature'),
    countIssue: document.getElementById('count-issue'),
    countChange: document.getElementById('count-change'),
    countDeprecation: document.getElementById('count-deprecation'),
    countAnnouncement: document.getElementById('count-announcement'),
    
    // Tweet Drawer elements
    tweetDrawer: document.getElementById('tweet-drawer'),
    closeDrawerBtn: document.getElementById('close-drawer-btn'),
    selectedTypeBadge: document.getElementById('selected-type-badge'),
    selectedDate: document.getElementById('selected-date'),
    selectedSummaryPreview: document.getElementById('selected-summary-preview'),
    tweetComposer: document.getElementById('tweet-composer'),
    charCounter: document.getElementById('char-counter'),
    tweetShareBtn: document.getElementById('tweet-share-btn'),
    toastContainer: document.getElementById('toast-container')
};

// Category Config (Icons and styles)
const categoryConfig = {
    'Feature': { icon: 'sparkles', class: 'feature' },
    'Issue': { icon: 'bug', class: 'issue' },
    'Change': { icon: 'git-commit', class: 'change' },
    'Deprecation': { icon: 'alert-triangle', class: 'deprecation' },
    'Announcement': { icon: 'megaphone', class: 'announcement' },
    'General': { icon: 'info', class: 'general' }
};

// Initialization
document.addEventListener('DOMContentLoaded', () => {
    fetchReleases();
    setupEventListeners();
});

// Setup Events
function setupEventListeners() {
    // Refresh action
    elements.refreshBtn.addEventListener('click', () => fetchReleases(true));
    elements.retryBtn.addEventListener('click', () => fetchReleases(true));
    
    // Search action
    elements.searchInput.addEventListener('input', handleSearch);
    elements.clearSearchBtn.addEventListener('click', () => {
        elements.searchInput.value = '';
        elements.clearSearchBtn.style.display = 'none';
        state.searchQuery = '';
        applyFiltersAndSearch();
    });
    
    // Category tabs action
    elements.categoryTabs.addEventListener('click', (e) => {
        const tab = e.target.closest('.filter-tab');
        if (!tab) return;
        
        // Remove active class from all tabs
        document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        
        state.activeCategory = tab.dataset.category;
        applyFiltersAndSearch();
    });
    
    // Reset filters empty state button
    elements.resetFiltersBtn.addEventListener('click', resetFilters);
    
    // Tweet composer input event to track char count
    elements.tweetComposer.addEventListener('input', updateCharCounter);
    
    // Tweet Share Action
    elements.tweetShareBtn.addEventListener('click', shareToX);
    
    // Close Drawer
    elements.closeDrawerBtn.addEventListener('click', deselectCurrentItem);
}

// Fetch Release Notes from Flask API
async function fetchReleases(forceRefresh = false) {
    showLoading();
    deselectCurrentItem();
    
    // Animate button
    elements.refreshBtn.classList.add('spinning');
    elements.refreshBtn.disabled = true;
    
    const url = `/api/releases${forceRefresh ? '?refresh=true' : ''}`;
    
    try {
        const response = await fetch(url);
        const data = await response.json();
        
        if (data.status === 'success' || data.status === 'warning') {
            state.allReleases = data.releases;
            state.lastFetched = new Date();
            
            if (data.status === 'warning') {
                showToast(data.message, 'info');
            } else if (forceRefresh) {
                showToast('Release notes successfully updated!', 'success');
            }
            
            updateLastUpdatedLabel();
            calculateStats();
            applyFiltersAndSearch();
        } else {
            throw new Error(data.message || 'Failed to fetch release notes.');
        }
    } catch (error) {
        console.error('Error fetching release notes:', error);
        showError(error.message);
        showToast('Error updating release notes: ' + error.message, 'error');
    } finally {
        elements.refreshBtn.classList.remove('spinning');
        elements.refreshBtn.disabled = false;
        lucide.createIcons();
    }
}

// Render Loading state
function showLoading() {
    elements.loadingState.style.display = 'flex';
    elements.timeline.style.display = 'none';
    elements.emptyState.style.display = 'none';
    elements.errorState.style.display = 'none';
}

// Render Error state
function showError(message) {
    elements.loadingState.style.display = 'none';
    elements.timeline.style.display = 'none';
    elements.emptyState.style.display = 'none';
    elements.errorState.style.display = 'flex';
    elements.errorMessage = message;
}

// Reset Search & Category Filters
function resetFilters() {
    elements.searchInput.value = '';
    elements.clearSearchBtn.style.display = 'none';
    state.searchQuery = '';
    state.activeCategory = 'All';
    
    document.querySelectorAll('.filter-tab').forEach(t => {
        if (t.dataset.category === 'All') {
            t.classList.add('active');
        } else {
            t.classList.remove('active');
        }
    });
    
    applyFiltersAndSearch();
}

// Handle real-time text search
function handleSearch(e) {
    state.searchQuery = e.target.value.trim().toLowerCase();
    if (state.searchQuery.length > 0) {
        elements.clearSearchBtn.style.display = 'flex';
    } else {
        elements.clearSearchBtn.style.display = 'none';
    }
    applyFiltersAndSearch();
}

// Update Last Sync Label
function updateLastUpdatedLabel() {
    if (!state.lastFetched) {
        elements.lastUpdatedTime.textContent = 'Never';
        return;
    }
    const options = { hour: '2-digit', minute: '2-digit', second: '2-digit' };
    elements.lastUpdatedTime.textContent = `Synced: ${state.lastFetched.toLocaleTimeString(undefined, options)}`;
}

// Stats Calculation & Display
function calculateStats() {
    const total = state.allReleases.length;
    
    // Count per category
    const counts = {
        All: total,
        Feature: 0,
        Issue: 0,
        Change: 0,
        Deprecation: 0,
        Announcement: 0,
        General: 0
    };
    
    state.allReleases.forEach(item => {
        const type = item.type;
        if (counts.hasOwnProperty(type)) {
            counts[type]++;
        } else {
            counts['General']++;
        }
    });
    
    // Update labels in tabs
    elements.countAll.textContent = counts.All;
    elements.countFeature.textContent = counts.Feature;
    elements.countIssue.textContent = counts.Issue;
    elements.countChange.textContent = counts.Change;
    elements.countDeprecation.textContent = counts.Deprecation;
    elements.countAnnouncement.textContent = counts.Announcement;
    
    // Update Stats Banner
    elements.statTotal.textContent = total;
    elements.statFeatures.textContent = counts.Feature;
    elements.statIssues.textContent = counts.Issue;
    
    // Calculate updates in the most recent month in feed
    let recentCount = 0;
    if (total > 0) {
        // Find the latest update date
        const dates = state.allReleases.map(r => new Date(r.updated)).filter(d => !isNaN(d));
        if (dates.length > 0) {
            const latestDate = new Date(Math.max(...dates));
            const latestMonth = latestDate.getMonth();
            const latestYear = latestDate.getFullYear();
            
            recentCount = state.allReleases.filter(item => {
                const itemDate = new Date(item.updated);
                return !isNaN(itemDate) && 
                       itemDate.getMonth() === latestMonth && 
                       itemDate.getFullYear() === latestYear;
            }).length;
        }
    }
    elements.statRecent.textContent = recentCount;
}

// Apply Category Filter and Search Text to compute display list
function applyFiltersAndSearch() {
    let list = state.allReleases;
    
    // 1. Filter by category
    if (state.activeCategory !== 'All') {
        list = list.filter(item => {
            if (state.activeCategory === 'General') {
                return item.type === 'General' || !categoryConfig.hasOwnProperty(item.type);
            }
            return item.type === state.activeCategory;
        });
    }
    
    // 2. Filter by search query
    if (state.searchQuery) {
        list = list.filter(item => {
            const contentPlain = stripHtml(item.content).toLowerCase();
            const titlePlain = item.date.toLowerCase();
            const typePlain = item.type.toLowerCase();
            
            return contentPlain.includes(state.searchQuery) || 
                   titlePlain.includes(state.searchQuery) ||
                   typePlain.includes(state.searchQuery);
        });
    }
    
    state.filteredReleases = list;
    renderTimeline();
}

// Render Timeline Tree
function renderTimeline() {
    elements.loadingState.style.display = 'none';
    
    if (state.filteredReleases.length === 0) {
        elements.timeline.style.display = 'none';
        elements.emptyState.style.display = 'flex';
        return;
    }
    
    elements.emptyState.style.display = 'none';
    elements.timeline.innerHTML = '';
    
    state.filteredReleases.forEach((item, index) => {
        const cardHTML = createTimelineItemHTML(item, index);
        elements.timeline.insertAdjacentHTML('beforeend', cardHTML);
    });
    
    elements.timeline.style.display = 'block';
    
    // Register Card and Tweet Action button click event listeners
    setupCardInteractions();
    
    // Trigger Lucide icons update
    lucide.createIcons();
}

// Generate HTML structure for single timeline item
function createTimelineItemHTML(item, index) {
    const config = categoryConfig[item.type] || categoryConfig['General'];
    const delay = (index % 10) * 0.05; // staggered animation delay
    
    // Check if currently selected
    const isSelected = state.selectedItem && state.selectedItem.id === item.id;
    const selectedClass = isSelected ? 'selected' : '';
    const activeSelectedBtnClass = isSelected ? 'active-selected' : '';
    
    return `
        <div class="timeline-item category-${config.class}" style="animation-delay: ${delay}s" id="wrapper-${item.id}">
            <div class="timeline-node" title="${item.type}">
                <i data-lucide="${config.icon}"></i>
            </div>
            <div class="timeline-card ${selectedClass}" data-id="${item.id}" id="card-${item.id}">
                <div class="card-header">
                    <div class="card-meta-left">
                        <span class="category-badge ${config.class}">${item.type}</span>
                        <span class="date-badge">
                            <i data-lucide="calendar"></i>
                            <span>${item.date}</span>
                        </span>
                    </div>
                    <div class="card-actions">
                        <button class="card-action-btn tweet-action-btn ${activeSelectedBtnClass}" title="Select update to Tweet" data-id="${item.id}">
                            <i data-lucide="twitter"></i>
                        </button>
                        <a href="${item.link}" target="_blank" rel="noopener noreferrer" class="card-action-btn" title="View official release notes source" onclick="event.stopPropagation()">
                            <i data-lucide="external-link"></i>
                        </a>
                    </div>
                </div>
                <div class="card-body">
                    ${item.content}
                </div>
            </div>
        </div>
    `;
}

// Setup Event Listeners for timeline items
function setupCardInteractions() {
    const cards = document.querySelectorAll('.timeline-card');
    cards.forEach(card => {
        card.addEventListener('click', (e) => {
            // Check if user clicked a link or the external-link button directly
            if (e.target.closest('a') || e.target.closest('[onclick]')) {
                return; 
            }
            
            const itemId = card.dataset.id;
            handleItemSelection(itemId);
        });
    });
    
    // Fast Tweet button on card
    const tweetBtns = document.querySelectorAll('.tweet-action-btn');
    tweetBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation(); // Stop card click triggering again
            const itemId = btn.dataset.id;
            handleItemSelection(itemId);
        });
    });
}

// Selection & Composer drawer controller
function handleItemSelection(itemId) {
    const selectedObj = state.allReleases.find(item => item.id === itemId);
    if (!selectedObj) return;
    
    // Toggle case: clicking already selected item deselects it
    if (state.selectedItem && state.selectedItem.id === itemId) {
        deselectCurrentItem();
        return;
    }
    
    // Deselect previous
    if (state.selectedItem) {
        const prevCard = document.getElementById(`card-${state.selectedItem.id}`);
        const prevTweetBtn = document.querySelector(`.tweet-action-btn[data-id="${state.selectedItem.id}"]`);
        if (prevCard) prevCard.classList.remove('selected');
        if (prevTweetBtn) prevTweetBtn.classList.remove('active-selected');
    }
    
    // Set new selected item
    state.selectedItem = selectedObj;
    
    // Visual Updates
    const card = document.getElementById(`card-${itemId}`);
    const tweetBtn = document.querySelector(`.tweet-action-btn[data-id="${itemId}"]`);
    if (card) card.classList.add('selected');
    if (tweetBtn) tweetBtn.classList.add('active-selected');
    
    // Populate Drawer
    const config = categoryConfig[selectedObj.type] || categoryConfig['General'];
    elements.selectedTypeBadge.className = `badge ${config.class}`;
    elements.selectedTypeBadge.textContent = selectedObj.type;
    elements.selectedDate.textContent = selectedObj.date;
    
    const plainTextBody = stripHtml(selectedObj.content).replace(/\s+/g, ' ').trim();
    elements.selectedSummaryPreview.textContent = plainTextBody;
    
    // Generate draft tweet content
    const defaultTweetText = generateTweetText(selectedObj);
    elements.tweetComposer.value = defaultTweetText;
    
    updateCharCounter();
    
    // Open Drawer
    elements.tweetDrawer.classList.add('open');
    elements.tweetComposer.focus();
    
    // Scroll composer into view slightly on mobile
    if (window.innerWidth < 768) {
        elements.tweetComposer.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
}

// Deselect selected items
function deselectCurrentItem() {
    if (state.selectedItem) {
        const card = document.getElementById(`card-${state.selectedItem.id}`);
        const tweetBtn = document.querySelector(`.tweet-action-btn[data-id="${state.selectedItem.id}"]`);
        if (card) card.classList.remove('selected');
        if (tweetBtn) tweetBtn.classList.remove('active-selected');
    }
    
    state.selectedItem = null;
    elements.tweetDrawer.classList.remove('open');
}

// Generate pre-populated Twitter text
function generateTweetText(item) {
    const dateStr = item.date;
    const typeStr = item.type.toUpperCase();
    const linkStr = item.link;
    const hashtagsStr = " #BigQuery #GoogleCloud";
    
    // Header & footer structure
    const header = `GCP BigQuery Update (${dateStr}) - [${typeStr}]:\n`;
    const footer = `\n\nRead more: ${linkStr}${hashtagsStr}`;
    
    const maxTweetLength = 280;
    const reservedLength = header.length + footer.length;
    const maxBodyLength = maxTweetLength - reservedLength;
    
    let bodyText = stripHtml(item.content)
        .replace(/\s+/g, ' ')
        .replace(/\s*[•*]\s*/g, '; ') // clean up lists for tweets
        .trim();
    
    // Truncate if it exceeds max size
    if (bodyText.length > maxBodyLength) {
        bodyText = bodyText.substring(0, maxBodyLength - 3) + "...";
    }
    
    return `${header}${bodyText}${footer}`;
}

// Update remaining character count
function updateCharCounter() {
    const currentLength = elements.tweetComposer.value.length;
    const remaining = 280 - currentLength;
    
    elements.charCounter.textContent = remaining;
    
    // Style counter based on warning levels
    if (remaining < 0) {
        elements.charCounter.className = 'char-counter danger';
        elements.tweetShareBtn.disabled = true;
    } else if (remaining <= 20) {
        elements.charCounter.className = 'char-counter warning';
        elements.tweetShareBtn.disabled = false;
    } else {
        elements.charCounter.className = 'char-counter';
        elements.tweetShareBtn.disabled = false;
    }
}

// Open Web intent for Twitter
function shareToX() {
    const text = elements.tweetComposer.value;
    if (text.length > 280) {
        showToast('Tweet content exceeds the 280 character limit!', 'error');
        return;
    }
    
    const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(twitterUrl, '_blank', 'noopener,noreferrer');
    
    showToast('Redirected to X / Twitter composer!', 'success');
    deselectCurrentItem();
}

// Helper: Strip HTML tags
function stripHtml(html) {
    const tempDiv = document.createElement("div");
    tempDiv.innerHTML = html;
    
    // Replace anchor tags with their labels
    const anchors = tempDiv.getElementsByTagName('a');
    for (let i = anchors.length - 1; i >= 0; i--) {
        const label = anchors[i].textContent;
        const textNode = document.createTextNode(label);
        anchors[i].parentNode.replaceChild(textNode, anchors[i]);
    }
    
    return tempDiv.textContent || tempDiv.innerText || "";
}

// Toast System
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let iconName = 'info';
    if (type === 'success') iconName = 'check-circle';
    if (type === 'error') iconName = 'alert-octagon';
    
    toast.innerHTML = `
        <i data-lucide="${iconName}"></i>
        <span>${message}</span>
    `;
    
    elements.toastContainer.appendChild(toast);
    lucide.createIcons();
    
    // Self-destruct after 4 seconds
    setTimeout(() => {
        toast.style.animation = 'toastSlideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1) reverse forwards';
        setTimeout(() => {
            toast.remove();
        }, 300);
    }, 4000);
}
