package com.ivantrj.glasslauncher;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

public final class GamesPillHelper {
    private GamesPillHelper() {}

    public static View[] attachGamesPill(Activity activity, View pillRowView, View[] originalPills) {
        if (!(pillRowView instanceof LinearLayout) || originalPills == null || originalPills.length == 0) {
            return originalPills;
        }
        try {
            LinearLayout row = (LinearLayout) pillRowView;
            View sample = originalPills[0];
            if (!(sample instanceof LinearLayout)) return originalPills;
            LinearLayout samplePill = (LinearLayout) sample;

            LinearLayout gamesPill = new LinearLayout(activity);
            gamesPill.setOrientation(LinearLayout.HORIZONTAL);
            gamesPill.setGravity(Gravity.CENTER_VERTICAL);
            gamesPill.setPadding(
                samplePill.getPaddingLeft(),
                samplePill.getPaddingTop(),
                samplePill.getPaddingRight(),
                samplePill.getPaddingBottom()
            );

            Drawable bg = samplePill.getBackground();
            if (bg != null && bg.getConstantState() != null) {
                gamesPill.setBackground(bg.getConstantState().newDrawable(activity.getResources()).mutate());
            }

            ViewGroup.LayoutParams sp = samplePill.getLayoutParams();
            if (sp instanceof LinearLayout.LayoutParams) {
                LinearLayout.LayoutParams src = (LinearLayout.LayoutParams) sp;
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(src.width, src.height);
                lp.setMargins(src.leftMargin, src.topMargin, src.rightMargin, src.bottomMargin);
                lp.setMarginStart(src.getMarginStart());
                lp.setMarginEnd(src.getMarginEnd());
                gamesPill.setLayoutParams(lp);
            }

            // Clone icon sizing from sample's first child (ImageView)
            float density = activity.getResources().getDisplayMetrics().density;
            int iconPx = Math.round(18f * density);
            ImageView icon = new ImageView(activity);
            icon.setImageDrawable(createGamepadDrawable(activity, Math.max(48, iconPx * 2)));
            if (samplePill.getChildCount() > 0 && samplePill.getChildAt(0) instanceof ImageView) {
                ImageView sIcon = (ImageView) samplePill.getChildAt(0);
                ViewGroup.LayoutParams ilp = sIcon.getLayoutParams();
                if (ilp instanceof LinearLayout.LayoutParams) {
                    LinearLayout.LayoutParams src = (LinearLayout.LayoutParams) ilp;
                    LinearLayout.LayoutParams nlp = new LinearLayout.LayoutParams(src.width, src.height);
                    nlp.setMargins(src.leftMargin, src.topMargin, src.rightMargin, src.bottomMargin);
                    nlp.setMarginStart(src.getMarginStart());
                    nlp.setMarginEnd(src.getMarginEnd());
                    icon.setLayoutParams(nlp);
                } else {
                    LinearLayout.LayoutParams nlp = new LinearLayout.LayoutParams(iconPx, iconPx);
                    nlp.setMarginEnd(Math.round(8f * density));
                    icon.setLayoutParams(nlp);
                }
            }
            gamesPill.addView(icon);

            // Clone label styling from sample's second child (TextView)
            TextView label = new TextView(activity);
            label.setText("Games");
            label.setSingleLine(true);
            if (samplePill.getChildCount() > 1 && samplePill.getChildAt(1) instanceof TextView) {
                TextView sText = (TextView) samplePill.getChildAt(1);
                label.setTextSize(TypedValue.COMPLEX_UNIT_PX, sText.getTextSize());
                label.setTextColor(sText.getTextColors());
                ViewGroup.LayoutParams tlp = sText.getLayoutParams();
                if (tlp instanceof LinearLayout.LayoutParams) {
                    LinearLayout.LayoutParams src = (LinearLayout.LayoutParams) tlp;
                    LinearLayout.LayoutParams nlp = new LinearLayout.LayoutParams(src.width, src.height);
                    nlp.setMargins(src.leftMargin, src.topMargin, src.rightMargin, src.bottomMargin);
                    nlp.setMarginStart(src.getMarginStart());
                    nlp.setMarginEnd(src.getMarginEnd());
                    label.setLayoutParams(nlp);
                }
            } else {
                label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f);
                label.setTextColor(Color.WHITE);
            }
            gamesPill.addView(label);

            // Ensure consistent spacing between Games and Inputs pill
            if (samplePill.getLayoutParams() instanceof LinearLayout.LayoutParams) {
                LinearLayout.LayoutParams sampleLp = (LinearLayout.LayoutParams) samplePill.getLayoutParams();
                if (sampleLp.getMarginStart() == 0 && originalPills.length > 1) {
                    ViewGroup.LayoutParams secondLp = originalPills[1].getLayoutParams();
                    if (secondLp instanceof LinearLayout.LayoutParams) {
                        int gap = ((LinearLayout.LayoutParams) secondLp).getMarginStart();
                        if (gap > 0) {
                            sampleLp.setMarginStart(gap);
                            samplePill.setLayoutParams(sampleLp);
                        }
                    }
                }
            }

            row.addView(gamesPill, 0);

            View[] out = new View[originalPills.length + 1];
            out[0] = gamesPill;
            System.arraycopy(originalPills, 0, out, 1, originalPills.length);
            return out;
        } catch (Throwable t) {
            return originalPills;
        }
    }

    public static void launchGames(Activity activity) {
        try {
            Intent intent = new Intent();
            intent.setClassName("com.pi.tvgames", "com.pi.tvgames.GamesActivity");
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
        } catch (Throwable t) {
            Toast.makeText(activity, "Games app not installed", Toast.LENGTH_SHORT).show();
        }
    }

    private static Drawable createGamepadDrawable(Activity activity, int size) {
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        float s = size / 24f;

        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setColor(0xE6FFFFFF);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(1.9f * s);
        stroke.setStrokeCap(Paint.Cap.ROUND);
        stroke.setStrokeJoin(Paint.Join.ROUND);

        // Rounded controller body
        RectF body = new RectF(2.5f * s, 6.5f * s, 21.5f * s, 17.5f * s);
        c.drawRoundRect(body, 5.2f * s, 5.2f * s, stroke);

        // D-pad plus on left
        c.drawLine(8.2f * s, 9.8f * s, 8.2f * s, 14.2f * s, stroke);
        c.drawLine(6.0f * s, 12.0f * s, 10.4f * s, 12.0f * s, stroke);

        // Two buttons on right
        Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        fill.setColor(0xFF38F2B8);
        fill.setStyle(Paint.Style.FILL);
        c.drawCircle(15.6f * s, 10.8f * s, 1.25f * s, fill);
        c.drawCircle(17.9f * s, 13.1f * s, 1.25f * s, fill);

        return new BitmapDrawable(activity.getResources(), bmp);
    }
}
