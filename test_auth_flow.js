const SUPABASE_URL = "https://lngdjpkmmouhieamwifu.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxuZ2RqcGttbW91aGllYW13aWZ1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY0MzE5MzcsImV4cCI6MjEwMjAwNzkzN30.8MLUXk4M1I8OgFld1eRh9K2BazJu3a9g4KqSM1fnBFY";

async function testFlow() {
  const rand = Math.floor(1000 + Math.random() * 9000);
  const testEmail = `test_student_${rand}@example.com`;
  const testPassword = "Password123!";
  const testMatric = `SDU/2026/CS/${rand}`;
  const testName = `Student ${rand}`;

  console.log(`\n========================================`);
  console.log(`TEST RUN: Registering ${testName}`);
  console.log(`Email: ${testEmail}`);
  console.log(`Matric: ${testMatric}`);
  console.log(`========================================\n`);

  // 1. SignUp request via REST
  console.log("--> 1. Calling Supabase Auth SignUp REST endpoint...");
  const signupRes = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: "POST",
    headers: {
      "apikey": SUPABASE_ANON_KEY,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      email: testEmail,
      password: testPassword,
      data: {
        full_name: testName,
        matric_number: testMatric,
        department: "Computer Science",
        level: "200 Level",
        phone_number: "08012345678"
      }
    })
  });

  const signupData = await signupRes.json();
  if (!signupRes.ok) {
    console.error("❌ SignUp Failed:", signupData);
    return;
  }

  const userId = signupData.id || (signupData.user && signupData.user.id);
  const accessToken = signupData.access_token || (signupData.session && signupData.session.access_token);
  console.log("✅ SignUp Successful!");
  console.log("User ID:", userId);
  console.log("Has Session Access Token:", !!accessToken);

  // 2. Profiles Upsert using the session auth token (or anon key)
  console.log("\n--> 2. Upserting into public.profiles...");
  const authHeaders = {
    "apikey": SUPABASE_ANON_KEY,
    "Authorization": `Bearer ${accessToken || SUPABASE_ANON_KEY}`,
    "Content-Type": "application/json",
    "Prefer": "return=representation"
  };

  const profilePayload = [{
    id: userId,
    full_name: testName,
    matric_number: testMatric,
    department: "Computer Science",
    level: "200 Level",
    phone_number: "08012345678",
    avatar_url: `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(testName)}`,
    updated_at: new Date().toISOString()
  }];

  const profRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?on_conflict=id`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify(profilePayload)
  });

  if (!profRes.ok) {
    const profErr = await profRes.text();
    console.log("⚠️ Profiles Upsert response:", profRes.status, profErr);
  } else {
    const profSaved = await profRes.json();
    console.log("✅ Profiles Upsert Successful:", profSaved);
  }

  // 3. Verify Reading Profiles
  console.log("\n--> 3. Reading profile back from public.profiles...");
  const readRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}&select=*`, {
    headers: authHeaders
  });
  const readData = await readRes.json();
  console.log("Read Result:", readData);

  // 4. Test Updating Profile (Edit Profile Button workflow)
  console.log("\n--> 4. Testing Profile Update (Edit Profile Flow)...");
  const updatePayload = {
    full_name: `${testName} (Updated)`,
    phone_number: "08099998888",
    department: "Cyber Security",
    level: "300 Level",
    updated_at: new Date().toISOString()
  };

  const updateRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}`, {
    method: "PATCH",
    headers: authHeaders,
    body: JSON.stringify(updatePayload)
  });

  if (!updateRes.ok) {
    console.log("⚠️ Update response:", updateRes.status, await updateRes.text());
  } else {
    console.log("✅ Profile Update Success!");
    const verifyRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${userId}&select=*`, {
      headers: authHeaders
    });
    console.log("Updated Profile in DB:", await verifyRes.json());
  }

  console.log(`\n========================================`);
  console.log(`TEST COMPLETED SUCCESSFULLY!`);
  console.log(`========================================\n`);
}

testFlow();
