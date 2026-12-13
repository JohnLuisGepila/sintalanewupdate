
<?php

require_once __DIR__ . "/../middleware/auth_middleware.php";

// Only teachers and administrators can create interventions.
// Adjust these role values if your users table uses different values.
$user = requireRole(["teacher", "admin"]);

// Allow POST requests only.
if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    jsonResponse(
        false,
        "Method not allowed.",
        null,
        405
    );
}

// Read JSON input.
$data = json_decode(
    file_get_contents("php://input"),
    true
);

if (!is_array($data)) {
    jsonResponse(
        false,
        "Invalid JSON input.",
        null,
        400
    );
}

// Required fields.
$student_id = trim($data["student_id"] ?? "");
$intervention_type = trim($data["intervention_type"] ?? "");
$description = trim($data["description"] ?? "");

// Optional fields.
$class_id = $data["class_id"] ?? null;
$action_taken = $data["action_taken"] ?? null;
$intervention_date = $data["intervention_date"] ?? null;
$follow_up_date = $data["follow_up_date"] ?? null;

// Validate required fields.
if (
    $student_id === "" ||
    $intervention_type === "" ||
    $description === ""
) {
    jsonResponse(
        false,
        "Student, intervention type, and description are required.",
        null,
        422
    );
}

// Validate UUID format.
$uuid_pattern =
    '/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i';

if (!preg_match($uuid_pattern, $student_id)) {
    jsonResponse(false, "Invalid student ID.", null, 422);
}

if ($class_id !== null && $class_id !== "") {

    if (
        !is_string($class_id) ||
        !preg_match($uuid_pattern, $class_id)
    ) {
        jsonResponse(false, "Invalid class ID.", null, 422);
    }

} else {
    $class_id = null;
}

// Validate dates.
function validDate($date) {

    if ($date === null || $date === "") {
        return true;
    }

    if (!is_string($date)) {
        return false;
    }

    $parsed = DateTime::createFromFormat("!Y-m-d", $date);

    return $parsed &&
           $parsed->format("Y-m-d") === $date;
}

if (
    !validDate($intervention_date) ||
    !validDate($follow_up_date)
) {
    jsonResponse(
        false,
        "Invalid date format. Use YYYY-MM-DD.",
        null,
        422
    );
}

// Use the database default when intervention_date is omitted.
if ($intervention_date === "") {
    $intervention_date = null;
}

// Normalize optional fields.
if ($follow_up_date === "") {
    $follow_up_date = null;
}

if (
    $intervention_date &&
    $follow_up_date &&
    $follow_up_date < $intervention_date
) {
    jsonResponse(
        false,
        "Follow-up date cannot be earlier than intervention date.",
        null,
        422
    );
}

// Validate optional text fields.
if ($action_taken !== null && !is_string($action_taken)) {
    jsonResponse(false, "Invalid action taken value.", null, 422);
}

if (
    !is_string($intervention_type) ||
    !is_string($description) ||
    strlen($intervention_type) > 100 ||
    strlen($description) > 10000 ||
    ($action_taken !== null && strlen($action_taken) > 10000)
) {
    jsonResponse(false, "Invalid intervention information.", null, 422);
}

$intervention_type = trim($intervention_type);
$description = trim($description);

if ($intervention_type === "" || $description === "") {
    jsonResponse(
        false,
        "Intervention type and description cannot be empty.",
        null,
        422
    );
}

// Prepare database record.
// Never accept created_by from the browser.
$payload = [
    "student_id" => $student_id,
    "created_by" => $user["id"],
    "intervention_type" => $intervention_type,
    "description" => $description,
    "action_taken" => $action_taken,
    "class_id" => $class_id
];

// Add dates only when supplied.
if ($intervention_date !== null) {
    $payload["intervention_date"] = $intervention_date;
}

if ($follow_up_date !== null) {
    $payload["follow_up_date"] = $follow_up_date;
}

try {

    // Verify that the student exists.
    $student = supabaseRequest(
        "GET",
        "students?select=id&id=eq." .
        urlencode($student_id)
    );

    if (
        !is_array($student["data"]) ||
        count($student["data"]) !== 1
    ) {
        jsonResponse(
            false,
            "Student not found.",
            null,
            404
        );
    }

    // Create intervention in Supabase.
    $result = supabaseRequest(
        "POST",
        "interventions",
        $payload,
        "return=representation"
    );

    jsonResponse(
        true,
        "Intervention created successfully.",
        $result["data"],
        201
    );

} catch (Exception $e) {

    error_log(
        "Intervention creation failed: " . $e->getMessage()
    );

    jsonResponse(
        false,
        "Unable to create intervention. Please try again.",
        null,
        500
    );
}
