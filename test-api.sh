#!/bin/bash

# Chat Demo Backend API Test Script
# Usage: ./test-api.sh

set -e

API_URL="http://localhost:3000"

echo "=== Chat Demo Backend API Test ==="
echo ""

# 1. Health Check
echo "1. Health Check"
curl -s "${API_URL}/healthz"
echo -e "\n"

# 2. Get Rooms
echo "2. Get Rooms"
ROOMS=$(curl -s "${API_URL}/rooms")
echo "$ROOMS" | jq -r '.[] | "  - \(.name) (ID: \(.id))"'
echo ""

# 3. Get Room ID
ROOM_ID=$(echo "$ROOMS" | jq -r '.[0].id')
echo "Using Room ID: $ROOM_ID"
echo ""

# 4. Post Message (Alice)
echo "3. Post Message from Alice"
cat > /tmp/test_message_alice.json << EOF
{
  "roomId": "$ROOM_ID",
  "userId": "alice",
  "body": "Hello! This is a test message from Alice."
}
EOF
RESULT=$(curl -s -X POST "${API_URL}/messages" \
  -H 'Content-Type: application/json' \
  -d @/tmp/test_message_alice.json)
echo "$RESULT" | jq
echo ""

# 5. Post Message (Bob)
echo "4. Post Message from Bob"
cat > /tmp/test_message_bob.json << EOF
{
  "roomId": "$ROOM_ID",
  "userId": "bob",
  "body": "Hi Alice! This is Bob replying to you."
}
EOF
RESULT=$(curl -s -X POST "${API_URL}/messages" \
  -H 'Content-Type: application/json' \
  -d @/tmp/test_message_bob.json)
echo "$RESULT" | jq
echo ""

# 6. Get Messages
echo "5. Get Messages from Room"
MESSAGES=$(curl -s "${API_URL}/messages?roomId=${ROOM_ID}")
echo "$MESSAGES" | jq -r '.[] | "  [\(.user.name)] \(.body)"'
echo ""

# 7. Create New Room
echo "6. Create New Room"
cat > /tmp/test_new_room.json << EOF
{
  "name": "Test Room $(date +%H%M%S)",
  "userId": "alice"
}
EOF
NEW_ROOM=$(curl -s -X POST "${API_URL}/rooms" \
  -H 'Content-Type: application/json' \
  -d @/tmp/test_new_room.json)
echo "$NEW_ROOM" | jq
NEW_ROOM_ID=$(echo "$NEW_ROOM" | jq -r '.id')
echo ""

# 8. Add Member to Room
echo "7. Add Bob to New Room"
cat > /tmp/test_add_member.json << EOF
{
  "userId": "bob"
}
EOF
MEMBER_RESULT=$(curl -s -X POST "${API_URL}/rooms/${NEW_ROOM_ID}/members" \
  -H 'Content-Type: application/json' \
  -d @/tmp/test_add_member.json)
echo "$MEMBER_RESULT" | jq
echo ""

# 9. Get Room Details
echo "8. Get New Room Details"
curl -s "${API_URL}/rooms/${NEW_ROOM_ID}" | jq
echo ""

# Cleanup
rm -f /tmp/test_message_alice.json /tmp/test_message_bob.json /tmp/test_new_room.json /tmp/test_add_member.json

echo "=== All Tests Completed ==="
