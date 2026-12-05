
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "gym": {
          Tables: {
            "alerts": {
                  Row: {
                    "created_at": string,"id": number,"kind": string,"level": string,"message": string,"sandbox_id": string,"signup_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"kind": string,"level": string,"message": string,"sandbox_id": string,"signup_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"kind"?: string,"level"?: string,"message"?: string,"sandbox_id"?: string,"signup_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "alerts_sandbox_id_fkey"
      columns: ["sandbox_id"]
isOneToOne: false
      referencedRelation: "sandboxes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alerts_signup_id_fkey"
      columns: ["signup_id"]
isOneToOne: false
      referencedRelation: "signups"
      referencedColumns: ["id"]
    }
                  ]
                },"checkouts": {
                  Row: {
                    "amount_cents": number,"created_at": string,"email": string,"follow_up_at": string,"follow_up_sent_at": string | null,"id": string,"name": string,"paid_at": string | null,"payment_ref": string,"plan": string,"sandbox_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"email": string,"follow_up_at": string,"follow_up_sent_at"?: string | null,"id"?: string,"name": string,"paid_at"?: string | null,"payment_ref": string,"plan": string,"sandbox_id": string,"status"?: string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"email"?: string,"follow_up_at"?: string,"follow_up_sent_at"?: string | null,"id"?: string,"name"?: string,"paid_at"?: string | null,"payment_ref"?: string,"plan"?: string,"sandbox_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "checkouts_sandbox_id_fkey"
      columns: ["sandbox_id"]
isOneToOne: false
      referencedRelation: "sandboxes"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "created_at": string,"detail": string,"id": number,"kind": string,"sandbox_id": string,"signup_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"detail": string,"id"?: never,"kind": string,"sandbox_id": string,"signup_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"detail"?: string,"id"?: never,"kind"?: string,"sandbox_id"?: string,"signup_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_sandbox_id_fkey"
      columns: ["sandbox_id"]
isOneToOne: false
      referencedRelation: "sandboxes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_signup_id_fkey"
      columns: ["signup_id"]
isOneToOne: false
      referencedRelation: "signups"
      referencedColumns: ["id"]
    }
                  ]
                },"membership_members": {
                  Row: {
                    "created_at": string,"door_code": string,"email": string,"external_ref": string,"id": string,"member_number": string,"name": string,"plan": string,"sandbox_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"door_code": string,"email": string,"external_ref": string,"id"?: string,"member_number": string,"name": string,"plan": string,"sandbox_id": string
                  }
                  Update: {
                    "created_at"?: string,"door_code"?: string,"email"?: string,"external_ref"?: string,"id"?: string,"member_number"?: string,"name"?: string,"plan"?: string,"sandbox_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "membership_members_sandbox_id_fkey"
      columns: ["sandbox_id"]
isOneToOne: false
      referencedRelation: "sandboxes"
      referencedColumns: ["id"]
    }
                  ]
                },"outbox": {
                  Row: {
                    "body": string,"checkout_id": string | null,"created_at": string,"id": number,"kind": string,"sandbox_id": string,"signup_id": string | null,"subject": string,"to_email": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"checkout_id"?: string | null,"created_at"?: string,"id"?: never,"kind": string,"sandbox_id": string,"signup_id"?: string | null,"subject": string,"to_email": string
                  }
                  Update: {
                    "body"?: string,"checkout_id"?: string | null,"created_at"?: string,"id"?: never,"kind"?: string,"sandbox_id"?: string,"signup_id"?: string | null,"subject"?: string,"to_email"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "outbox_checkout_id_fkey"
      columns: ["checkout_id"]
isOneToOne: false
      referencedRelation: "checkouts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "outbox_sandbox_id_fkey"
      columns: ["sandbox_id"]
isOneToOne: false
      referencedRelation: "sandboxes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "outbox_signup_id_fkey"
      columns: ["signup_id"]
isOneToOne: false
      referencedRelation: "signups"
      referencedColumns: ["id"]
    }
                  ]
                },"sandbox_openings": {
                  Row: {
                    "id": number,"ip_hash": string,"opened_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"ip_hash": string,"opened_at"?: string
                  }
                  Update: {
                    "id"?: never,"ip_hash"?: string,"opened_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"sandboxes": {
                  Row: {
                    "created_at": string,"expires_at": string,"id": string,"membership_mode": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"membership_mode"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"membership_mode"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"settings": {
                  Row: {
                    "name": string,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "name": string,"value": string
                  }
                  Update: {
                    "name"?: string,"value"?: string
                  }
                  Relationships: [
                    
                  ]
                },"signups": {
                  Row: {
                    "amount_cents": number,"attempts": number,"completed_at": string | null,"created_at": string,"door_code": string | null,"email": string,"id": string,"last_error": string | null,"locked_until": string | null,"member_number": string | null,"name": string,"next_attempt_at": string,"payment_id": string,"plan": string,"sandbox_id": string,"stale_alerted": boolean,"status": string,"temp_pass": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"attempts"?: number,"completed_at"?: string | null,"created_at"?: string,"door_code"?: string | null,"email": string,"id"?: string,"last_error"?: string | null,"locked_until"?: string | null,"member_number"?: string | null,"name": string,"next_attempt_at"?: string,"payment_id": string,"plan": string,"sandbox_id": string,"stale_alerted"?: boolean,"status"?: string,"temp_pass": string
                  }
                  Update: {
                    "amount_cents"?: number,"attempts"?: number,"completed_at"?: string | null,"created_at"?: string,"door_code"?: string | null,"email"?: string,"id"?: string,"last_error"?: string | null,"locked_until"?: string | null,"member_number"?: string | null,"name"?: string,"next_attempt_at"?: string,"payment_id"?: string,"plan"?: string,"sandbox_id"?: string,"stale_alerted"?: boolean,"status"?: string,"temp_pass"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "signups_sandbox_id_fkey"
      columns: ["sandbox_id"]
isOneToOne: false
      referencedRelation: "sandboxes"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "claim_due_signups":
{ Args: { "max_count": number,"secret": string }; Returns: {
              "amount_cents": number,
"attempts": number,
"completed_at": string | null,
"created_at": string,
"door_code": string | null,
"email": string,
"id": string,
"last_error": string | null,
"locked_until": string | null,
"member_number": string | null,
"name": string,
"next_attempt_at": string,
"payment_id": string,
"plan": string,
"sandbox_id": string,
"stale_alerted": boolean,
"status": string,
"temp_pass": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "signups"
        isOneToOne: false
        isSetofReturn: true
      } },
"claim_signup":
{ Args: { "p_signup_id": string,"secret": string }; Returns: {
              "amount_cents": number,
"attempts": number,
"completed_at": string | null,
"created_at": string,
"door_code": string | null,
"email": string,
"id": string,
"last_error": string | null,
"locked_until": string | null,
"member_number": string | null,
"name": string,
"next_attempt_at": string,
"payment_id": string,
"plan": string,
"sandbox_id": string,
"stale_alerted": boolean,
"status": string,
"temp_pass": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "signups"
        isOneToOne: false
        isSetofReturn: true
      } },
"clean_up_expired_sandboxes":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"current_sandbox_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"duration_text":
{ Args: { "seconds": number }; Returns: string
                           },
"email_follow_up":
{ Args: { "c": Omit<Database["gym"]['Tables']["checkouts"]['Row'], Database["gym"]['Tables']["checkouts"]['ComputedFields']>,"reason": string }; Returns: undefined
                           },
"email_signup":
{ Args: { "p_kind": string,"s": Omit<Database["gym"]['Tables']["signups"]['Row'], Database["gym"]['Tables']["signups"]['ComputedFields']> }; Returns: undefined
                           },
"expire_checkout":
{ Args: { "p_payment_ref": string,"secret": string }; Returns: boolean
                           },
"finish_attempt":
{ Args: { "p_door_code"?: string,"p_error"?: string,"p_member_number"?: string,"p_outcome": string,"p_signup_id": string,"secret": string }; Returns: {
              "amount_cents": number,
"attempts": number,
"completed_at": string | null,
"created_at": string,
"door_code": string | null,
"email": string,
"id": string,
"last_error": string | null,
"locked_until": string | null,
"member_number": string | null,
"name": string,
"next_attempt_at": string,
"payment_id": string,
"plan": string,
"sandbox_id": string,
"stale_alerted": boolean,
"status": string,
"temp_pass": string
            }
                          SetofOptions: {
        from: "*"
        to: "signups"
        isOneToOne: true
        isSetofReturn: false
      } },
"kick_worker":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"membership_create":
{ Args: { "p_email": string,"p_external_ref": string,"p_name": string,"p_plan": string,"p_sandbox_id": string,"secret": string }; Returns: {
              "created_at": string,
"door_code": string,
"email": string,
"external_ref": string,
"id": string,
"member_number": string,
"name": string,
"plan": string,
"sandbox_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "membership_members"
        isOneToOne: true
        isSetofReturn: false
      } },
"membership_find":
{ Args: { "p_external_ref": string,"p_sandbox_id": string,"secret": string }; Returns: {
              "created_at": string,
"door_code": string,
"email": string,
"external_ref": string,
"id": string,
"member_number": string,
"name": string,
"plan": string,
"sandbox_id": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "membership_members"
        isOneToOne: false
        isSetofReturn: true
      } },
"membership_mode":
{ Args: { "p_sandbox_id": string,"secret": string }; Returns: string
                           },
"money":
{ Args: { "cents": number }; Returns: string
                           },
"open_sandbox":
{ Args: { "daily_limit": number,"ip_hash": string }; Returns: {
              "created_at": string,
"expires_at": string,
"id": string,
"membership_mode": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "sandboxes"
        isOneToOne: true
        isSetofReturn: false
      } },
"queue_email":
{ Args: { "p_body": string,"p_checkout_id": string,"p_kind": string,"p_sandbox_id": string,"p_signup_id": string,"p_subject": string,"p_to": string }; Returns: undefined
                           },
"raise_stale_alerts":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"record_payment":
{ Args: { "p_amount_cents": number,"p_email": string,"p_name": string,"p_payment_id": string,"p_plan": string,"p_sandbox_id": string,"secret": string }; Returns: {
              "duplicate": boolean,"signup_id": string
            }[]
                           },
"require_secret":
{ Args: { "given": string,"setting_name": string }; Returns: undefined
                           },
"send_due_follow_ups":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"set_membership_mode":
{ Args: { "mode": string }; Returns: {
              "created_at": string,
"expires_at": string,
"id": string,
"membership_mode": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "sandboxes"
        isOneToOne: true
        isSetofReturn: false
      } },
"start_checkout":
{ Args: { "p_amount_cents": number,"p_email": string,"p_name": string,"p_payment_ref": string,"p_plan": string }; Returns: {
              "amount_cents": number,
"created_at": string,
"email": string,
"follow_up_at": string,
"follow_up_sent_at": string | null,
"id": string,
"name": string,
"paid_at": string | null,
"payment_ref": string,
"plan": string,
"sandbox_id": string,
"status": string
            }
                          SetofOptions: {
        from: "*"
        to: "checkouts"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "gym">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "gym": {
          Enums: {
            
          }
        }
} as const
