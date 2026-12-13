
<?php
require_once __DIR__ . "/supabase.php";
function supabaseRequest(
    $method,
    $endpoint,
    $data = null
) {
    $url = SUPABASE_URL . "/rest/v1/" . $endpoint;
    $curl = curl_init($url);

    $headers = [
        "apikey: " . SUPABASE_SECRET_KEY,
        "Authorization: Bearer " . SUPABASE_SECRET_KEY,
        "Content-Type: application/json",
        "Accept: application/json"
    ];

    curl_setopt_array($curl, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_TIMEOUT => 20
    ]);

    if ($data !== null) {
        curl_setopt(
            $curl,
            CURLOPT_POSTFIELDS,
            json_encode($data)
        );
    }

    $response = curl_exec($curl);
    $statusCode = curl_getinfo(
        $curl,
        CURLINFO_HTTP_CODE
    );

    if ($response === false) {
        $error = curl_error($curl);
        curl_close($curl);
        throw new Exception($error);
    }

    curl_close($curl);
    return [
        "status" => $statusCode,
        "data" => json_decode($response, true)
    ];
}
?>
