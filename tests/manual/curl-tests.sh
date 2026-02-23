#!/bin/bash
# ═══════════════════════════════════════════════════════════════
# OrderSync CRM API — Manual cURL Test Suite
# ═══════════════════════════════════════════════════════════════
# Usage:
#   1. Set your BASE_URL and API_KEY below
#   2. Run: bash tests/manual/curl-tests.sh
#
# For OAuth2 testing, also set OAUTH_TOKEN
# ═══════════════════════════════════════════════════════════════

# ── Configuration ────────────────────────────────────────────
BASE_URL="${BASE_URL:-http://localhost:3000}"
API_KEY="${API_KEY:-osk_YOUR_API_KEY_HERE}"
OAUTH_TOKEN="${OAUTH_TOKEN:-}"
OAUTH_CLIENT_ID="${OAUTH_CLIENT_ID:-}"
OAUTH_CLIENT_SECRET="${OAUTH_CLIENT_SECRET:-}"
OAUTH_REDIRECT_URI="${OAUTH_REDIRECT_URI:-http://localhost:3000/callback}"

GREEN="\033[0;32m"
RED="\033[0;31m"
YELLOW="\033[0;33m"
CYAN="\033[0;36m"
NC="\033[0m"

PASS=0
FAIL=0
SKIP=0

check_status() {
  local test_name="$1"
  local expected_status="$2"
  local actual_status="$3"
  local body="$4"

  if [ "$actual_status" == "$expected_status" ]; then
    echo -e "  ${GREEN}✓ PASS${NC} $test_name (HTTP $actual_status)"
    PASS=$((PASS + 1))
  else
    echo -e "  ${RED}✗ FAIL${NC} $test_name (expected $expected_status, got $actual_status)"
    echo -e "    Body: $(echo "$body" | head -c 200)"
    FAIL=$((FAIL + 1))
  fi
}

# ═══════════════════════════════════════════════════════════════
echo -e "\n${CYAN}═══ OrderSync CRM API — Manual Test Suite ═══${NC}"
echo -e "Base URL: $BASE_URL"
echo -e "API Key:  ${API_KEY:0:12}..."
echo ""

# ── 1. API Key Authentication ─────────────────────────────────
echo -e "${CYAN}── 1. API Key Authentication ──${NC}"

# Test: Valid API key → /api/v1/shop
RESP=$(curl -s -w "\n%{http_code}" -H "X-Api-Key: $API_KEY" "$BASE_URL/api/v1/shop")
STATUS=$(echo "$RESP" | tail -1)
BODY=$(echo "$RESP" | sed '$d')
check_status "GET /api/v1/shop with valid API key" "200" "$STATUS" "$BODY"

# Test: No auth headers → 401
RESP=$(curl -s -w "\n%{http_code}" "$BASE_URL/api/v1/shop")
STATUS=$(echo "$RESP" | tail -1)
BODY=$(echo "$RESP" | sed '$d')
check_status "GET /api/v1/shop with no auth → 401" "401" "$STATUS" "$BODY"

# Test: Invalid API key → 401
RESP=$(curl -s -w "\n%{http_code}" -H "X-Api-Key: osk_invalid_fake_key" "$BASE_URL/api/v1/shop")
STATUS=$(echo "$RESP" | tail -1)
BODY=$(echo "$RESP" | sed '$d')
check_status "GET /api/v1/shop with invalid API key → 401" "401" "$STATUS" "$BODY"

# ── 2. HTTP Method Enforcement ─────────────────────────────────
echo -e "\n${CYAN}── 2. HTTP Method Enforcement ──${NC}"

# Test: POST → 405
RESP=$(curl -s -w "\n%{http_code}" -X POST -H "X-Api-Key: $API_KEY" "$BASE_URL/api/v1/shop")
STATUS=$(echo "$RESP" | tail -1)
BODY=$(echo "$RESP" | sed '$d')
check_status "POST /api/v1/shop → 405 Method Not Allowed" "405" "$STATUS" "$BODY"

# Test: PUT → 405
RESP=$(curl -s -w "\n%{http_code}" -X PUT -H "X-Api-Key: $API_KEY" "$BASE_URL/api/v1/customers")
STATUS=$(echo "$RESP" | tail -1)
BODY=$(echo "$RESP" | sed '$d')
check_status "PUT /api/v1/customers → 405" "405" "$STATUS" "$BODY"

# ── 3. Endpoints ──────────────────────────────────────────────
echo -e "\n${CYAN}── 3. REST API v1 Endpoints ──${NC}"

# Shop
RESP=$(curl -s -w "\n%{http_code}" -H "X-Api-Key: $API_KEY" "$BASE_URL/api/v1/shop")
STATUS=$(echo "$RESP" | tail -1)
BODY=$(echo "$RESP" | sed '$d')
check_status "GET /api/v1/shop" "200" "$STATUS" "$BODY"

# Customers list
RESP=$(curl -s -w "\n%{http_code}" -H "X-Api-Key: $API_KEY" "$BASE_URL/api/v1/customers?limit=2")
STATUS=$(echo "$RESP" | tail -1)
BODY=$(echo "$RESP" | sed '$d')
check_status "GET /api/v1/customers?limit=2" "200" "$STATUS" "$BODY"

# Orders list
RESP=$(curl -s -w "\n%{http_code}" -H "X-Api-Key: $API_KEY" "$BASE_URL/api/v1/orders?limit=2")
STATUS=$(echo "$RESP" | tail -1)
BODY=$(echo "$RESP" | sed '$d')
check_status "GET /api/v1/orders?limit=2" "200" "$STATUS" "$BODY"

# Products list
RESP=$(curl -s -w "\n%{http_code}" -H "X-Api-Key: $API_KEY" "$BASE_URL/api/v1/products?limit=2")
STATUS=$(echo "$RESP" | tail -1)
BODY=$(echo "$RESP" | sed '$d')
check_status "GET /api/v1/products?limit=2" "200" "$STATUS" "$BODY"

# Inventory
RESP=$(curl -s -w "\n%{http_code}" -H "X-Api-Key: $API_KEY" "$BASE_URL/api/v1/inventory?limit=2")
STATUS=$(echo "$RESP" | tail -1)
BODY=$(echo "$RESP" | sed '$d')
check_status "GET /api/v1/inventory?limit=2" "200" "$STATUS" "$BODY"

# ── 4. Pagination (cursor) ────────────────────────────────────
echo -e "\n${CYAN}── 4. Pagination ──${NC}"

# First page
RESP=$(curl -s -H "X-Api-Key: $API_KEY" "$BASE_URL/api/v1/customers?limit=1")
CURSOR=$(echo "$RESP" | grep -o '"endCursor":"[^"]*"' | head -1 | sed 's/"endCursor":"//;s/"//')
if [ -n "$CURSOR" ] && [ "$CURSOR" != "null" ]; then
  echo -e "  ${GREEN}✓${NC} Got cursor: ${CURSOR:0:20}..."
  RESP2=$(curl -s -w "\n%{http_code}" -H "X-Api-Key: $API_KEY" "$BASE_URL/api/v1/customers?limit=1&cursor=$CURSOR")
  STATUS2=$(echo "$RESP2" | tail -1)
  check_status "GET /api/v1/customers with cursor (page 2)" "200" "$STATUS2"
else
  echo -e "  ${YELLOW}⊘ SKIP${NC} Pagination test – no cursor (not enough data)"
  SKIP=$((SKIP + 1))
fi

# ── 5. Search/Query ───────────────────────────────────────────
echo -e "\n${CYAN}── 5. Search/Query ──${NC}"

RESP=$(curl -s -w "\n%{http_code}" -H "X-Api-Key: $API_KEY" "$BASE_URL/api/v1/customers?query=test")
STATUS=$(echo "$RESP" | tail -1)
check_status "GET /api/v1/customers?query=test" "200" "$STATUS"

RESP=$(curl -s -w "\n%{http_code}" -H "X-Api-Key: $API_KEY" "$BASE_URL/api/v1/orders?query=fulfilled")
STATUS=$(echo "$RESP" | tail -1)
check_status "GET /api/v1/orders?query=fulfilled" "200" "$STATUS"

# ── 6. OAuth2 Bearer Token (if configured) ───────────────────
echo -e "\n${CYAN}── 6. OAuth2 Bearer Token ──${NC}"

if [ -n "$OAUTH_TOKEN" ]; then
  RESP=$(curl -s -w "\n%{http_code}" -H "Authorization: Bearer $OAUTH_TOKEN" "$BASE_URL/api/v1/shop")
  STATUS=$(echo "$RESP" | tail -1)
  check_status "GET /api/v1/shop with Bearer token" "200" "$STATUS"
else
  echo -e "  ${YELLOW}⊘ SKIP${NC} OAuth2 Bearer tests – set OAUTH_TOKEN env var"
  SKIP=$((SKIP + 1))
fi

# ── 7. OAuth2 Flow (if configured) ───────────────────────────
echo -e "\n${CYAN}── 7. OAuth2 Authorization Flow ──${NC}"

if [ -n "$OAUTH_CLIENT_ID" ] && [ -n "$OAUTH_CLIENT_SECRET" ]; then
  # Test authorize endpoint
  RESP=$(curl -s -w "\n%{http_code}" "$BASE_URL/api/oauth/authorize?client_id=$OAUTH_CLIENT_ID&redirect_uri=$OAUTH_REDIRECT_URI&response_type=code&scope=read:customers,read:orders")
  STATUS=$(echo "$RESP" | tail -1)
  check_status "GET /api/oauth/authorize" "200" "$STATUS"

  # Token endpoint – missing grant_type → 400
  RESP=$(curl -s -w "\n%{http_code}" -X POST -H "Content-Type: application/json" \
    -d '{"client_id":"'"$OAUTH_CLIENT_ID"'","client_secret":"'"$OAUTH_CLIENT_SECRET"'"}' \
    "$BASE_URL/api/oauth/token")
  STATUS=$(echo "$RESP" | tail -1)
  check_status "POST /api/oauth/token without grant_type → 400" "400" "$STATUS"
else
  echo -e "  ${YELLOW}⊘ SKIP${NC} OAuth2 flow tests – set OAUTH_CLIENT_ID and OAUTH_CLIENT_SECRET"
  SKIP=$((SKIP + 2))
fi

# ═══════════════════════════════════════════════════════════════
# Summary
# ═══════════════════════════════════════════════════════════════
echo ""
echo -e "${CYAN}═══ Summary ═══${NC}"
echo -e "  ${GREEN}Passed: $PASS${NC}"
echo -e "  ${RED}Failed: $FAIL${NC}"
echo -e "  ${YELLOW}Skipped: $SKIP${NC}"
TOTAL=$((PASS + FAIL))
echo -e "  Total:  $TOTAL"
echo ""

if [ $FAIL -gt 0 ]; then
  echo -e "${RED}Some tests failed!${NC}"
  exit 1
else
  echo -e "${GREEN}All tests passed!${NC}"
  exit 0
fi
