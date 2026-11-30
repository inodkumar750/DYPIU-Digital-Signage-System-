package `in`.ac.dypiu.campuscast.tv

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ResolveInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.provider.Settings
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.security.SecureRandom

/**
 * What the DYPIU OS screen needs from Android: the list of real apps, their icons, launching them,
 * and the app's own update + pairing settings. Exposed to the local loader page as `DypiuAndroid`.
 *
 * The WebView also hosts pages from the campus server (signage, which may embed third-party content),
 * and addJavascriptInterface is visible to every frame. So everything that changes something takes a token
 * that only the local loader page receives (it is injected into the top frame after it loads).
 */
class OsBridge(private val activity: MainActivity) {

    /** Set by the activity when the local loader page has finished loading. */
    val token: String = ByteArray(18).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }

    private val pm: PackageManager get() = activity.packageManager

    // ── Apps and icons ──
    private fun launcherIntents(): List<Intent> = listOf(
        Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER),
        Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
    )

    private fun resolveApps(): List<ResolveInfo> {
        val seen = HashSet<String>()
        val out = ArrayList<ResolveInfo>()
        for (intent in launcherIntents()) {
            for (ri in pm.queryIntentActivities(intent, 0)) {
                val pkg = ri.activityInfo?.packageName ?: continue
                if (pkg == activity.packageName) continue          // DYPIU OS itself is not an app in its own list
                if (seen.add(pkg)) out.add(ri)
            }
        }
        return out.sortedBy { it.loadLabel(pm).toString().lowercase() }
    }

    /** Package → launch intent: the TV (leanback) entry first, the phone-style entry as a fallback. */
    fun launchIntentFor(pkg: String): Intent? =
        pm.getLeanbackLaunchIntentForPackage(pkg) ?: pm.getLaunchIntentForPackage(pkg)

    /** PNG bytes of an installed app's icon, or null. Called from WebView's network thread. */
    fun iconPng(pkg: String): ByteArray? {
        return try {
            val d = if (pkg == CAST_ID) {
                val pk = mirrorPackage() ?: castIntent()?.resolveActivity(pm)?.packageName ?: "com.android.settings"
                pm.getApplicationIcon(pk)
            } else pm.getApplicationIcon(pkg)
            val size = 256
            val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val c = Canvas(bmp)
            d.setBounds(0, 0, size, size)
            d.draw(c)
            val bos = ByteArrayOutputStream()
            bmp.compress(Bitmap.CompressFormat.PNG, 100, bos)
            bmp.recycle()
            bos.toByteArray()
        } catch (_: Exception) {
            null
        }
    }

    // ── Screen Mirroring: Google TV has no launcher icon for it, so DYPIU OS lists a built-in entry ──
    private val CAST_ID = "dypiu.screen.mirroring"

    /** The TV's own mirroring app (FastCast, Miracast, Screen Share...), best name match first. */
    private fun mirrorPackage(): String? {
        return try {
            val apps = resolveApps()
            for (pat in listOf("fastcast", "miracast", "screen ?mirror", "mirror", "screen ?shar", "\\bcast\\b")) {
                val re = Regex(pat, RegexOption.IGNORE_CASE)
                apps.firstOrNull { re.containsMatchIn(it.loadLabel(pm).toString()) }?.let { return it.activityInfo.packageName }
            }
            null
        } catch (_: Exception) { null }
    }

    /** Cast settings of the TV, only when it really has such a screen (never Wi-Fi or other unrelated settings). */
    private fun castIntent(): Intent? =
        listOf(Intent("android.settings.CAST_SETTINGS"), Intent("com.google.android.settings.CAST_SETTINGS"))
            .firstOrNull { it.resolveActivity(pm) != null }

    private fun ok(t: String) = t == token

    // ── JavaScript interface ──
    @JavascriptInterface
    fun getInfo(): String {
        val prefs = activity.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE)
        val o = JSONObject()
        o.put("server", MainActivity.apiBase(MainActivity.withScheme(prefs.getString(MainActivity.KEY_SERVER_URL, "") ?: "")) ?: "")
        o.put("screen", prefs.getString(MainActivity.KEY_SCREEN_ID, "") ?: "")
        o.put("key", prefs.getString(MainActivity.KEY_DEVICE_KEY, "") ?: "")
        o.put("versionName", activity.installedVersionName())
        o.put("updateLog", prefs.getString(MainActivity.KEY_UPDATE_LOG, "") ?: "")
        return o.toString()
    }

    @JavascriptInterface
    fun listApps(): String {
        val a = JSONArray()
        try {
            for (ri in resolveApps()) {
                a.put(JSONObject().put("id", ri.activityInfo.packageName).put("title", ri.loadLabel(pm).toString()))
            }
            a.put(JSONObject().put("id", CAST_ID).put("title", "Screen Mirroring"))
        } catch (_: Exception) {
        }
        return a.toString()
    }

    @JavascriptInterface
    fun launch(t: String, pkg: String) {
        if (!ok(t) || !Regex("^[A-Za-z0-9._]+$").matches(pkg)) return
        activity.runOnUiThread {
            val intent = if (pkg == CAST_ID) (mirrorPackage()?.let { launchIntentFor(it) } ?: castIntent()) else launchIntentFor(pkg)
            var done = false
            if (intent != null) {
                try {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
                    activity.startActivity(intent)
                    done = true
                } catch (_: Exception) {
                }
            }
            activity.emit(JSONObject().put("event", "launchResult").put("id", pkg).put("ok", done).put("text", if (done) "" else "not installed"))
        }
    }

    @JavascriptInterface
    fun checkUpdate(t: String) { if (ok(t)) activity.checkAppUpdate(manual = true, thenInstall = false) }

    @JavascriptInterface
    fun checkAndInstall(t: String) { if (ok(t)) activity.checkAppUpdate(manual = true, thenInstall = true) }

    @JavascriptInterface
    fun installUpdate(t: String) { if (ok(t)) activity.checkAppUpdate(manual = true, thenInstall = true) }

    @JavascriptInterface
    fun setServer(t: String, url: String) { if (ok(t)) activity.saveServerAndReload(url) }

    @JavascriptInterface
    fun clearPairing(t: String) { if (ok(t)) activity.clearPairing() }

    @JavascriptInterface
    fun reload(t: String) { if (ok(t)) activity.runOnUiThread { activity.reloadOs() } }

    @JavascriptInterface
    fun openSettings(t: String) {
        if (!ok(t)) return
        activity.runOnUiThread {
            try {
                activity.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            } catch (_: Exception) {
            }
        }
    }
}
