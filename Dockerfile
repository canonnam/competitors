FROM python:3.13-alpine AS access_geo
COPY scripts/fetch_access_geoip.py /tmp/
RUN python /tmp/fetch_access_geoip.py /geoip/dbip-city-lite.mmdb

FROM node:22-alpine AS knowledge
WORKDIR /build
COPY assets/competitors-data.js assets/news-badge.js ./assets/
COPY scripts/build_competitor_knowledge.cjs ./scripts/build_competitor_knowledge.cjs
COPY data/competitor_adjacent.json ./data/
RUN mkdir -p data && node scripts/build_competitor_knowledge.cjs
COPY assets/statistics-data.js ./assets/
COPY scripts/build_service_catalogs.cjs ./scripts/build_service_catalogs.cjs
RUN node scripts/build_service_catalogs.cjs
COPY scripts/badge-qa/package*.json ./scripts/badge-qa/
RUN npm ci --prefix scripts/badge-qa --ignore-scripts --no-audit --no-fund
COPY scripts/badge-qa/verify.cjs ./scripts/badge-qa/
COPY assets/*.js ./assets/
COPY assets/vendor/ ./assets/vendor/
COPY *.html test_navigation.cjs test_news_badge.cjs ./
COPY data/card_updates.json data/admin_reference.json ./data/
RUN node --test test_navigation.cjs test_news_badge.cjs scripts/badge-qa/verify.cjs

FROM python:3.13-alpine

WORKDIR /app
COPY requirements.txt /app/
RUN pip install --no-cache-dir -r requirements.txt
COPY claim_check.py claim-check.html app.py naver_ads.py competitor_news.py wiki_chat.py agency_news.py business_support.py iris_support.py support_feedback.py search_visibility.py reputation_watch.py index.html competitors.html competitor-uiux.html competitor-news.html agency-news.html ai-hub-data.html naver-ads.html search-visibility.html reputation-watch.html operating-costs.html borrowing-status.html nearby-facilities.html statistics.html trend.html support-resources.html knowledge.html facility-acquisition.html facility-3d.html /app/
COPY assets /app/assets
COPY payroll.html /app/
COPY payroll_insurance.py payroll-insurance.html /app/
COPY severance.py severance.html /app/
COPY templates /app/templates
COPY facility_observation.py facility_collection.py facility_projects.py facility_access.py facility-map-login.html /app/
COPY access_ips.py access-ips.html /app/
COPY --from=access_geo /geoip /app/geoip
COPY liability_insurance.py liability-insurance.html /app/
COPY resident_movement.py /app/
COPY recipient_history.py recipient-history.html /app/
COPY bank_transactions.py bank-transactions.html /app/
COPY admin-reference.html /app/
COPY card_updates.py borrowing_balances.py /app/
COPY erp_longterm_verification.py erp-longterm-verification.html /app/
COPY business_plan_library.py business-plan-library.html governance_library.py operating-regulations.html operating-committee.html safety-plan-library.html infection-guidelines.html budget-library.html /app/
COPY robots.txt favicon.ico /app/
COPY data /app/data
COPY service_knowledge.py /app/
COPY card_knowledge.py /app/
COPY aeo_missions.py /app/
COPY web_search_results.py naver_web_results.py /app/
COPY support_applications.py support_documents.py support-prep.html /app/
COPY support_projects.py support-projects.html support-share.html /app/
COPY website_intake.py website_telegram.py website-requests.html /app/
COPY staff_eval.py staff-eval.html staff-eval-session.html /app/
COPY --from=knowledge /build/data/competitor_knowledge.json /app/data/competitor_knowledge.json
COPY --from=knowledge /build/data/statistics_knowledge.json /app/data/statistics_knowledge.json
COPY nginx /app/nginx

ENV PYTHONUNBUFFERED=1
EXPOSE 8080
COPY clarity_report.py clarity-report.html /app/
CMD ["python", "app.py"]
