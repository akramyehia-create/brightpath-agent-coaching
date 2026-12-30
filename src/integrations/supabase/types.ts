export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      agents: {
        Row: {
          created_at: string
          email: string
          emp_id: string | null
          id: string
          job_title: string
          name: string
          owner_id: string
          team_leader: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          emp_id?: string | null
          id?: string
          job_title?: string
          name: string
          owner_id?: string
          team_leader?: string
        }
        Update: {
          created_at?: string
          email?: string
          emp_id?: string | null
          id?: string
          job_title?: string
          name?: string
          owner_id?: string
          team_leader?: string
        }
        Relationships: []
      }
      allowed_leads: {
        Row: {
          added_by: string
          created_at: string
          email: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string
          created_at?: string
          email: string
        }
        Update: {
          added_by?: string
          created_at?: string
          email?: string
        }
        Relationships: []
      }
      kpi_targets: {
        Row: {
          metric: string
          owner_id: string
          target: number
        }
        ComputedFields: never
        Insert: {
          metric: string
          owner_id?: string
          target: number
        }
        Update: {
          metric?: string
          owner_id?: string
          target?: number
        }
        Relationships: []
      }
      one_on_ones: {
        Row: {
          action_items: string
          agent_id: string
          completed_at: string | null
          created_at: string
          id: string
          improvements: string
          kpi_recap: string
          meeting_date: string
          meeting_time: string
          next_checkin: string | null
          owner_id: string
          sent_at: string | null
          shared_at: string | null
          status: string
          strengths: string
        }
        ComputedFields: never
        Insert: {
          action_items?: string
          agent_id: string
          completed_at?: string | null
          created_at?: string
          id?: string
          improvements?: string
          kpi_recap?: string
          meeting_date: string
          meeting_time: string
          next_checkin?: string | null
          owner_id?: string
          sent_at?: string | null
          shared_at?: string | null
          status?: string
          strengths?: string
        }
        Update: {
          action_items?: string
          agent_id?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          improvements?: string
          kpi_recap?: string
          meeting_date?: string
          meeting_time?: string
          next_checkin?: string | null
          owner_id?: string
          sent_at?: string | null
          shared_at?: string | null
          status?: string
          strengths?: string
        }
        Relationships: [
          {
            foreignKeyName: "one_on_ones_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      review_action_items: {
        Row: {
          assignee: string
          created_at: string
          description: string
          done: boolean
          due_date: string | null
          id: string
          owner_id: string
          review_id: string
        }
        ComputedFields: never
        Insert: {
          assignee?: string
          created_at?: string
          description: string
          done?: boolean
          due_date?: string | null
          id?: string
          owner_id?: string
          review_id: string
        }
        Update: {
          assignee?: string
          created_at?: string
          description?: string
          done?: boolean
          due_date?: string | null
          id?: string
          owner_id?: string
          review_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_action_items_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      reviews: {
        Row: {
          created_at: string
          highlights: string
          id: string
          owner_id: string
          period_start: string
          review_type: string
          root_cause: string
          team: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          highlights?: string
          id?: string
          owner_id?: string
          period_start: string
          review_type: string
          root_cause?: string
          team?: string
        }
        Update: {
          created_at?: string
          highlights?: string
          id?: string
          owner_id?: string
          period_start?: string
          review_type?: string
          root_cause?: string
          team?: string
        }
        Relationships: []
      }
      user_profiles: {
        Row: {
          agent_id: string | null
          approved_at: string | null
          created_at: string
          email: string
          status: string
          team: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          approved_at?: string | null
          created_at?: string
          email?: string
          status?: string
          team?: string
          user_id: string
        }
        Update: {
          agent_id?: string | null
          approved_at?: string | null
          created_at?: string
          email?: string
          status?: string
          team?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_profiles_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      weekly_kpis: {
        Row: {
          adherence: number | null
          agent_id: string
          aht: number | null
          coaching_notes: string
          created_at: string
          csat: number | null
          fcr: number | null
          id: string
          owner_id: string
          qa: number | null
          tht: number | null
          tickets: number | null
          week_start: string
        }
        ComputedFields: never
        Insert: {
          adherence?: number | null
          agent_id: string
          aht?: number | null
          coaching_notes?: string
          created_at?: string
          csat?: number | null
          fcr?: number | null
          id?: string
          owner_id?: string
          qa?: number | null
          tht?: number | null
          tickets?: number | null
          week_start: string
        }
        Update: {
          adherence?: number | null
          agent_id?: string
          aht?: number | null
          coaching_notes?: string
          created_at?: string
          csat?: number | null
          fcr?: number | null
          id?: string
          owner_id?: string
          qa?: number | null
          tht?: number | null
          tickets?: number | null
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_kpis_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_update_user: {
        Args: {
          _agent_id: string
          _role: Database["public"]["Enums"]["app_role"]
          _status: string
          _team: string
          _user_id: string
        }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_superadmin: { Args: Record<PropertyKey, never>; Returns: boolean }
      manages_agent: { Args: { _agent_id: string }; Returns: boolean }
      manages_team: { Args: { _team: string }; Returns: boolean }
      my_agent_id: { Args: Record<PropertyKey, never>; Returns: string }
    }
    Enums: {
      app_role: "lead" | "superadmin" | "agent"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["lead", "superadmin", "agent"],
    },
  },
} as const
