<?php

require_once __DIR__ . "/../config/supabase.php";

/**
 * Reusable Supabase REST API request function.
 *
 * @param string $method HTTP method
 * @param string $endpoint Supabase table and query
 * @param array|null $body Request data
 * @param string|null $prefer Optional Prefer header
 * @return array Supabase response
 */
function supabaseRequest(
    $method,
    $endpoint,
    $body = null,
    $prefer = null
) {
    $allowedMethods = ["GET", "POST", "PATCH", "DELETE"];

    $method = strtoupper($method);

    if (!in_array($method, $allowedMethods, true)) {
        throw new InvalidArgumentException(
            "Unsupported HTTP method."
        );
    }

    $url = rtrim(SUPABASE_URL, "/") .
           "/rest/v1/" . ltrim($endpoint, "/");

    $headers = [
        "apikey: " . SUPABASE_SECRET_KEY,
        "Authorization: Bearer " . SUPABASE_SECRET_KEY,
        "Content-Type: application/json",
        "Accept: application/json"
    ];

    if ($prefer !== null) {
        $headers[] = "Prefer: " . $prefer;
    }

    // Reuse one connection to Supabase for every call in this request,
    // instead of opening a new secure connection each time.
    static $curl = null;

    if ($curl === null) {
        $curl = curl_init();
    } else {
        curl_reset($curl);
    }

    curl_setopt_array($curl, [
        CURLOPT_URL => $url,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 30
    ]);

    if ($body !== null) {
        $jsonBody = json_encode($body);

        if ($jsonBody === false) {
            throw new RuntimeException(
                "Unable to encode request data."
            );
        }

        curl_setopt(
            $curl,
            CURLOPT_POSTFIELDS,
            $jsonBody
        );
    }

    $response = curl_exec($curl);
    $httpCode = curl_getinfo(
        $curl,
        CURLINFO_HTTP_CODE
    );

    $curlError = curl_error($curl);

    if ($response === false) {
        throw new RuntimeException(
            "Supabase connection failed: " . $curlError
        );
    }

    $decoded = json_decode($response, true);

    if ($httpCode < 200 || $httpCode >= 300) {
        $errorMessage = is_array($decoded)
            ? ($decoded["message"] ?? "Supabase request failed.")
            : "Supabase request failed.";

        throw new RuntimeException(
            "Supabase HTTP " . $httpCode . ": " . $errorMessage
        );
    }

    return [
        "status" => $httpCode,
        "data" => $decoded
    ];
}