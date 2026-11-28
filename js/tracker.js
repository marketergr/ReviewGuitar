//ReviewsGuitar.com Global Outbound & UTM Attribution Tracker
(function() {
    document.addEventListener('click', function(e) {
        const link = e.target.closest('a');
        if (!link || !link.href) return;

        const href = link.href;
        const isAmazon = href.includes('amazon.com');
        const isGoLink = href.includes('/go/');
        const isQuizLink = href.includes('/quiz');

        // /go/ links are counted by go.html itself ('affiliate_redirect'), so only direct Amazon links fire here.
        if (isAmazon && !isGoLink) {
            const urlParams = new URLSearchParams(window.location.search);
            const utmSource = urlParams.get('utm_source') || (document.referrer.includes('youtube.com') ? 'youtube' : 'organic');
            const utmMedium = urlParams.get('utm_medium') || 'website';
            const utmCampaign = urlParams.get('utm_campaign') || window.location.pathname;
            const linkText = (link.innerText || link.getAttribute('aria-label') || 'affiliate_btn').trim().substring(0, 60);

            if (typeof gtag === 'function') {
                gtag('event', 'affiliate_click', {
                    'event_category': 'Affiliate Outbound',
                    'event_label': href,
                    'button_text': linkText,
                    'source_page': window.location.pathname,
                    'utm_source': utmSource,
                    'utm_medium': utmMedium,
                    'utm_campaign': utmCampaign
                });
            }
        } else if (isQuizLink) {
            if (typeof gtag === 'function') {
                gtag('event', 'quiz_funnel_entry', {
                    'event_category': 'Quiz Funnel',
                    'source_page': window.location.pathname
                });
            }
        }
    });
})();
